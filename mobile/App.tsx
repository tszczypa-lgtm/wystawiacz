import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Directory, File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { Asset, usePermissions } from 'expo-media-library';
import { type Capture, type Photo, newCapture, readCapture } from './src/capture';

function CaptureScreen() {
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const [, requestGallery] = usePermissions({ writeOnly: true, granularPermissions: ['photo'] });
  const camera = useRef<CameraView>(null), state = useRef<Capture | null>(null), revision = useRef(0), lock = useRef(false);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [active, setActive] = useState(true), [gallery, setGallery] = useState(false);
  const [notice, setNotice] = useState('Test aparatu. Sesja lokalna - jeszcze bez polaczenia z komputerem.');
  const directory = new Directory(Paths.document, 'capture');
  function persist(value: Capture) {
    readCapture(value);
    const next = revision.current + 1, file = new File(directory, `session-${next % 2}.json`);
    // Alternate slots preserve the preceding complete save if a write is interrupted.
    file.create({ overwrite: true }); file.write(JSON.stringify({ revision: next, capture: value }));
    revision.current = next; state.current = value; setCapture(value);
  }
  useEffect(() => {
    let mounted = true;
    void (async () => {
      directory.create({ idempotent: true, intermediates: true });
      const saved: { revision: number; capture: Capture }[] = [];
      for (const slot of [0, 1]) {
        const file = new File(directory, `session-${slot}.json`);
        if (file.exists) try { const item = JSON.parse(await file.text()); if (Number.isSafeInteger(item.revision) && item.revision > 0) saved.push({ revision: item.revision, capture: readCapture(item.capture) }); } catch { /* Try the other save slot. */ }
      }
      if (!mounted) return;
      if (saved.length) { const item = saved.sort((a, b) => b.revision - a.revision)[0]; revision.current = item.revision; state.current = item.capture; setCapture(item.capture); }
      else if ([0, 1].some(slot => new File(directory, `session-${slot}.json`).exists)) throw Error('Nie odczytano lokalnego zapisu. Niczego nie nadpisano.');
      else persist(newCapture(Crypto.randomUUID(), Crypto.randomUUID()));
    })().catch(error => setNotice(String(error.message || error)));
    const subscription = AppState.addEventListener('change', next => { setActive(next === 'active'); setReady(false); });
    return () => { mounted = false; subscription.remove(); };
  }, []);
  const part = capture?.parts.find(item => item.id === capture.currentPartId);
  function updateComment(comment: string) {
    const current = state.current; if (!current) return;
    try { persist({ ...current, parts: current.parts.map(item => item.id === current.currentPartId ? { ...item, comment } : item) }); }
    catch { setNotice('Nie zapisano komentarza. Nie zamykaj aplikacji.'); }
  }
  async function takePhoto() {
    if (lock.current || !ready || !state.current || !camera.current) return;
    lock.current = true; setBusy(true);
    try {
      if (!(await requestGallery()).granted) throw Error('Zezwol na zapis zdjec w galerii. Zdjecie nie zostalo zrobione.');
      const current = state.current, target = current.parts.find(item => item.id === current.currentPartId)!;
      if (target.photos.length >= 40) throw Error('Maksymalnie 40 zdjec czesci. Przejdz do nastepnej.');
      if (!camera.current) throw Error('Poczekaj na podglad aparatu po nadaniu uprawnien, potem kliknij Zdjecie.');
      const picture = await camera.current.takePictureAsync({ quality: 1 });
      if (!picture?.uri) throw Error('Aparat nie zwrocil zdjecia.');
      const id = Crypto.randomUUID(), name = `WYST_${target.id}_${id}.jpg`, file = new File(directory, name);
      new File(picture.uri).copy(file);
      if (file.size > 20 * 1024 * 1024) throw Error('Zdjecie przekracza 20 MB. Kopia pozostala w aplikacji.');
      const photo: Photo = { id, name, mime: 'image/jpeg', size: file.size, sha256: await file.digest('SHA-256'), uri: file.uri, inGallery: false };
      const added = { ...current, parts: current.parts.map(item => item.id === target.id ? { ...item, photos: [...item.photos, photo] } : item) };
      persist(added);
      await Asset.create(file.uri);
      persist({ ...added, parts: added.parts.map(item => ({ ...item, photos: item.photos.map(value => value.id === id ? { ...value, inGallery: true } : value) })) });
      setNotice('Zdjecie zapisane w galerii i przypisane do tej czesci.');
    } catch (error) { setNotice(`${(error as Error).message} Jezeli zdjecie jest w podgladzie, kopia lokalna pozostala; zapis do galerii mogl sie nie udac.`); }
    finally { lock.current = false; setBusy(false); }
  }
  function nextPart() {
    const current = state.current; if (!current || lock.current) return;
    if (current.parts.length >= 200) { setNotice('Limit 200 czesci sesji.'); return; }
    const next = { id: Crypto.randomUUID(), comment: '', photos: [] };
    try { persist({ ...current, parts: [...current.parts, next], currentPartId: next.id }); setNotice('Nowa czesc. Poprzednie zdjecia i komentarz zostaly zachowane.'); }
    catch { setNotice('Nie utworzono nastepnej czesci. Poprzedni zapis zostal zachowany.'); }
  }
  function removePhoto(photo: Photo) {
    Alert.alert('Usunac z tej czesci?', 'Kopia w galerii telefonu pozostanie. Usuwamy przypisanie w aplikacji.', [
      { text: 'Anuluj', style: 'cancel' }, { text: 'Usun', style: 'destructive', onPress: () => {
        const current = state.current; if (!current || lock.current) return;
        try { persist({ ...current, parts: current.parts.map(item => ({ ...item, photos: item.photos.filter(value => value.id !== photo.id) })) }); }
        catch { setNotice('Nie zapisano usuniecia. Poprzedni zapis zostal zachowany.'); }
      } },
    ]);
  }
  const button = (label: string, action: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={action} style={[styles.button, (disabled || busy) && styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
  return <SafeAreaView style={styles.screen}><StatusBar style="light" />
    <View style={styles.header}><Text style={styles.title}>Wystawiacz</Text><Text style={styles.text}>Czesc {capture ? capture.parts.findIndex(item => item.id === capture.currentPartId) + 1 : '-'}</Text></View>
    <Text style={styles.notice}>{notice}</Text>
    <View style={styles.camera}>
      {cameraPermission?.granted && active && !gallery ? <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" mode="picture" onCameraReady={() => setReady(true)} onMountError={error => setNotice(error.message)} /> : <View style={styles.center}>{button('Wlacz aparat', () => void requestCamera())}</View>}
      {busy && <Text style={styles.saving}>Zapisywanie...</Text>}
    </View>
    <TextInput accessibilityLabel="Komentarz czesci" style={styles.comment} multiline editable={Boolean(capture) && !busy} maxLength={6000} value={part?.comment || ''} onChangeText={updateComment} placeholder="Komentarz - mozesz dyktowac mikrofonem klawiatury" placeholderTextColor="#8895a7" />
    <View style={styles.actions}>{button('Zdjecie', () => void takePhoto(), !ready || !part)}{button('Nastepna czesc', nextPart, !part)}</View>
    <View style={styles.actions}>{button(`Galeria (${part?.photos.length || 0})`, () => { setReady(false); setGallery(true); }, !part)}{button('Usun ostatnie', () => { if (part?.photos.length) removePhoto(part.photos.at(-1)!); }, !part?.photos.length)}</View>
    <Modal visible={gallery} onRequestClose={() => setGallery(false)} animationType="slide"><SafeAreaView style={styles.screen}>
      {button('Wroc do aparatu', () => setGallery(false))}
      <ScrollView>{capture?.parts.map((item, index) => <View key={item.id}><Text style={styles.title}>Czesc {index + 1}</Text><Text style={styles.text}>{item.comment}</Text>{item.photos.map(photo => <View key={photo.id}><Image source={{ uri: photo.uri }} style={styles.photo} resizeMode="contain" /><Text style={styles.text}>{photo.inGallery ? 'Zapisano w galerii' : 'Zapis do galerii niepotwierdzony'}</Text>{button('Usun z czesci', () => removePhoto(photo))}</View>)}</View>)}</ScrollView>
    </SafeAreaView></Modal>
  </SafeAreaView>;
}

export default function App() { return <SafeAreaProvider><CaptureScreen /></SafeAreaProvider>; }
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0c1118', padding: 14, gap: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#ff6500', fontSize: 22, fontWeight: '700' }, text: { color: '#e5eaf2', fontSize: 14 },
  notice: { color: '#b7c2d0', fontSize: 12 }, camera: { flex: 1, minHeight: 160, overflow: 'hidden', borderRadius: 14, backgroundColor: '#1b2635' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' }, comment: { color: '#fff', backgroundColor: '#182331', padding: 12, borderRadius: 12, minHeight: 65, maxHeight: 110 },
  actions: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' }, button: { padding: 14, minHeight: 48, borderRadius: 12, backgroundColor: '#ad4400', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' }, disabled: { opacity: 0.4 }, saving: { color: '#fff', backgroundColor: '#000a', padding: 10 }, photo: { width: '100%', height: 300, marginTop: 16 },
});
