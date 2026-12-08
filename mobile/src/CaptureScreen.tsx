import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Asset, usePermissions } from 'expo-media-library';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { newCapture, type Capture, type Photo } from './capture';
import { SESSION_PART_LIMIT, continuationName } from './session-series';
import { syncDraft, type Draft, type Repository, type Settings } from './store';
import { mergeSessions, readCaptureSession, readSessionDirectory, workspacePreview, type SessionEntry, type PreviewRow } from './native-session-directory';
import { makePhoto, photoBatches, shareCapture, discardNewPhoto } from './native-photo';
import type { Api } from './api';
import { Button, Row, ui } from './ui';

export function CaptureScreen({repository:repo,api,visible,onBusyChange}:{repository:Repository;api?:Api;visible:boolean;onBusyChange:(busy:boolean)=>void}){
  const [cameraPermission,requestCamera]=useCameraPermissions();
  const [,requestGallery]=usePermissions({writeOnly:true,granularPermissions:['photo']});
  const camera=useRef<CameraView>(null),state=useRef<Draft|null>(null),lock=useRef(false),syncLock=useRef(false),directoryLock=useRef(false);
  const failedSync=useRef(new Map<string,{revision:number;offline:boolean}>()),serverSessions=useRef<SessionEntry[]>([]);
  const isVisible=useRef(visible);isVisible.current=visible;
  const isActive=useRef(true);
  const dimensions=useWindowDimensions(),wide=dimensions.width>dimensions.height;
  const [draft,setDraft]=useState<Draft|null>(null),[settings,setSettings]=useState<Settings>(()=>({...repo.settings(),autoSync:true})),[view,setView]=useState<'camera'|'gallery'|'settings'|'preview'>('camera');
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[active,setActive]=useState(true),[syncing,setSyncing]=useState(false),[recording,setRecording]=useState(false);
  const [notice,setNotice]=useState('Zdjecia automatycznie zapisujemy w galerii.'),[error,setError]=useState(''),[name,setName]=useState('');
  const [sessions,setSessions]=useState<SessionEntry[]>([]),[interim,setInterim]=useState(''),[directoryNotice,setDirectoryNotice]=useState('');
  const [preview,setPreview]=useState<{name:string;rows:PreviewRow[]}|null>(null),[retryTick,setRetryTick]=useState(0);
  const [facing,setFacing]=useState<'back'|'front'>('back'),[zoom,setZoom]=useState(0),[torch,setTorch]=useState(false);
  const speech=useRef<{session:string;part:string;base:string;final:string;interim:string}|null>(null);
  function show(value:Draft){state.current=value;setDraft(value);}
  function persist(capture:Capture){show(repo.put(capture));}
  const capture=draft?.capture,part=capture?.parts.find(item=>item.id===capture.currentPartId);
  const blocked=busy||recording;
  useEffect(()=>{onBusyChange(visible&&blocked);return()=>onBusyChange(false);},[blocked,visible,onBusyChange]);
  useEffect(()=>{
    try{const latest=repo.list()[0];show(latest||repo.put(newCapture(Crypto.randomUUID(),Crypto.randomUUID())));}catch(error){setError((error as Error).message);}
    const subscription=AppState.addEventListener('change',next=>{isActive.current=next==='active';setActive(next==='active');setReady(false);if(next!=='active')ExpoSpeechRecognitionModule.stop();else{for(const [id,failure] of failedSync.current)if(failure.offline)failedSync.current.delete(id);setRetryTick(value=>value+1);}});
    return()=>{subscription.remove();ExpoSpeechRecognitionModule.abort();};
  },[repo]);
  useEffect(()=>{if(!visible){setReady(false);ExpoSpeechRecognitionModule.stop();}},[visible]);
  useEffect(()=>{if(!visible||view==='camera')return;const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(!blocked){setView('camera');setReady(false);}return true;});return()=>back.remove();},[view,visible,blocked]);
  useEffect(()=>{setName(capture?.name||'');},[capture?.id,capture?.name]);
  useEffect(()=>{try{setSessions(mergeSessions(serverSessions.current,repo.list()));}catch(error){setError((error as Error).message);}},[repo,draft]);
  useEffect(()=>{
    if(!api||!active||blocked||syncing)return;
    if([...failedSync.current.values()].some(value=>value.offline))return;
    try{if(!repo.list().some(value=>value.dirty&&failedSync.current.get(value.capture.id)?.revision!==value.localRevision))return;}catch(error){setError((error as Error).message);return;}
    const timer=setTimeout(()=>void synchronize(false),3000);return()=>clearTimeout(timer);
  },[api,repo,draft?.capture.id,draft?.localRevision,draft?.dirty,active,blocked,syncing,retryTick]);
  useEffect(()=>{if(active&&api)void refreshSessions();},[api,repo,active]);
  useEffect(()=>{
    if(!active||!api)return;
    // Only metadata reads probe recovery; failed writes are not blindly replayed.
    const timer=setInterval(()=>{if([...failedSync.current.values()].some(value=>value.offline))void refreshSessions();},30000);
    return()=>clearInterval(timer);
  },[api,active,repo]);
  async function synchronize(explicit=true){
    if(!state.current||syncLock.current||lock.current||recording||!active)return;
    if(!api){setError('Zaloguj sie na konto Wystawiacza, aby sesja byla widoczna na komputerze.');return;}
    syncLock.current=true;setSyncing(true);if(explicit)setError('');
    try{
      for(const pending of repo.list().filter(value=>value.dirty)){
        if(lock.current||!isActive.current)break;
        const failure=failedSync.current.get(pending.capture.id);
        if(!explicit&&failure?.revision===pending.localRevision)continue;
        try{
          await syncDraft(repo,pending.capture.id,api);
          failedSync.current.delete(pending.capture.id);
          setNotice('Sesje i komentarze zapisywane automatycznie. Zdjecia zostaja w galerii telefonu.');
        }catch(error){
          const message=(error as Error).message;
          failedSync.current.set(pending.capture.id,{revision:repo.get(pending.capture.id)?.localRevision||pending.localRevision,offline:!((error as {status?:number}).status)&&!/Konflikt|konto|logow|konta|wersj|potwierdz|sesj/i.test(message)});
          setError(message+' Kopia pozostala na telefonie.');
          break;
        }finally{if(state.current?.capture.id===pending.capture.id)show(repo.get(pending.capture.id)!);}
      }
      setSessions(mergeSessions(serverSessions.current,repo.list()));
    }catch(error){
      setError((error as Error).message+' Kopia pozostala na telefonie.');
    }finally{syncLock.current=false;setSyncing(false);}
  }
  async function task(action:()=>Promise<void>){
    if(lock.current||recording)return;lock.current=true;setBusy(true);setError('');
    try{await action();}catch(error){setError((error as Error).message||String(error));}finally{lock.current=false;setBusy(false);}
  }
  function updateComment(comment:string){const current=state.current?.capture;if(!current)return;persist({...current,parts:current.parts.map(value=>value.id===current.currentPartId?{...value,comment:comment.slice(0,6000)}:value)});}
  function commentSpeech(final:boolean,text:string){
    const target=speech.current,current=state.current?.capture;if(!target||!current||target.session!==current.id||target.part!==current.currentPartId)return;
    if(final){target.final=[target.final,text].filter(Boolean).join(' ');target.interim='';setInterim('');updateComment([target.base,target.final].filter(Boolean).join(' '));}
    else{target.interim=text;setInterim(text);}
  }
  useSpeechRecognitionEvent('result',event=>{const text=event.results[0]?.transcript;if(text)try{commentSpeech(event.isFinal,text);}catch(error){setError((error as Error).message);ExpoSpeechRecognitionModule.stop();}});
  useSpeechRecognitionEvent('end',()=>{try{if(speech.current?.interim)commentSpeech(true,speech.current.interim);}catch(error){setError((error as Error).message);}speech.current=null;setRecording(false);setInterim('');});
  useSpeechRecognitionEvent('error',event=>{if(event.error!=='no-speech'&&event.error!=='aborted')setError(`Dyktowanie: ${event.message||event.error}. Tekst pozostaje zapisany; mozesz uzyc mikrofonu klawiatury.`);});
  function changeSettings(patch:Partial<Settings>){try{const next={...settings,...patch};repo.saveSettings(next);setSettings(next);return true;}catch(error){setError((error as Error).message);return false;}}
  async function dictate(){
    if(recording){ExpoSpeechRecognitionModule.stop();return;}
    if(lock.current||!part||!capture)return;
    if(settings.speech==='ask'){
      Alert.alert('Dyktowanie komentarza','Usluga telefonu moze przesylac glos do Google/Apple. Wystawiacz zapisze tylko tekst, bez pliku audio.',[{text:'Anuluj',style:'cancel'},{text:'Zgadzam sie',onPress:()=>{if(changeSettings({speech:'system'}))void startSpeech(false);}}]);return;
    }
    await startSpeech(settings.speech==='local');
  }
  async function startSpeech(local:boolean){
    if(lock.current||recording)return;
    const expected=state.current?.capture;if(!expected)return;
    lock.current=true;setBusy(true);
    try{
      if(!ExpoSpeechRecognitionModule.isRecognitionAvailable())throw Error('Telefon nie udostepnia rozpoznawania mowy. Wlacz usluge rozpoznawania Google lub mikrofon klawiatury.');
      if(local&&(Platform.OS==='android'&&Number(Platform.Version)<33||!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()))throw Error('Ten telefon nie gwarantuje rozpoznawania tylko lokalnie. Wybierz usluge telefonu po zgodzie albo mikrofon klawiatury.');
      if(!(await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted)throw Error('Zezwol na mikrofon i rozpoznawanie mowy w ustawieniach telefonu.');
      const current=state.current?.capture,selected=current?.parts.find(item=>item.id===current.currentPartId);if(!current||!selected||!isVisible.current||expected.id!==current.id||expected.currentPartId!==selected.id)return;
      speech.current={session:current.id,part:selected.id,base:selected.comment,final:'',interim:''};setRecording(true);setError('');
      ExpoSpeechRecognitionModule.start({lang:'pl-PL',interimResults:true,continuous:true,requiresOnDeviceRecognition:local,recordingOptions:{persist:false}});
    }catch(error){speech.current=null;setRecording(false);setError((error as Error).message);}finally{lock.current=false;setBusy(false);}
  }
  async function takePhoto(){
    if(lock.current||recording||!ready||!camera.current||!state.current)return;
    await task(async()=>{
      if(!(await requestGallery()).granted)throw Error('Zezwol na zapis zdjec w galerii. Zdjecie nie zostalo zrobione.');
      const current=state.current!.capture,target=current.parts.find(item=>item.id===current.currentPartId)!;
      if(target.photos.length>=40)throw Error('Maksymalnie 40 zdjec czesci. Przejdz do nastepnej.');
      if(!camera.current)throw Error('Poczekaj na podglad aparatu po nadaniu uprawnien.');
      const picture=await camera.current.takePictureAsync({quality:1});
      if(!picture?.uri)throw Error('Aparat nie zwrocil zdjecia.');
      const photo=await makePhoto(picture,target.id,settings.cameraMode);
      const latest=state.current!.capture;
      persist({...latest,parts:latest.parts.map(item=>item.id===target.id?{...item,photos:[...item.photos,photo]}:item)});
      await saveToGallery(photo);
      setNotice('Zdjecie zapisane w galerii i przypisane do czesci.');
    });
  }
  async function saveToGallery(photo:Photo){
    let saved=false;
    try{
      await Asset.create(photo.uri);
      saved=true;
      const latest=state.current!.capture;
      persist({...latest,parts:latest.parts.map(item=>({...item,photos:item.photos.map(value=>value.id===photo.id?{...value,inGallery:true}:value)}))});
    }catch(error){throw Error(saved?`Zdjecie jest w galerii, ale nie zapisano lokalnego potwierdzenia. Nie ponawiaj zdjecia. ${(error as Error).message}`:`Zdjecie pozostalo w sesji telefonu. Nie potwierdzono galerii: ${(error as Error).message}`);}
  }
  async function systemCamera(){await task(async()=>{
    const current=state.current?.capture,target=current?.parts.find(item=>item.id===current.currentPartId);if(!current||!target)return;
    if(target.photos.length>=40)throw Error('Maksymalnie 40 zdjec czesci. Przejdz do nastepnej.');
    if(!(await requestCamera()).granted||!(await requestGallery()).granted)throw Error('Pozwol na aparat i zapis do galerii.');
    const result=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:1,cameraType:facing==='front'?ImagePicker.CameraType.front:ImagePicker.CameraType.back});
    if(result.canceled)return;
    const source=result.assets[0];if(!source?.uri)throw Error('Aparat telefonu nie zwrocil zdjecia.');
    const photo=await makePhoto({uri:source.uri,width:source.width,height:source.height,mime:source.mimeType||'image/jpeg'},target.id,settings.cameraMode);
    const latest=state.current!.capture;
    persist({...latest,parts:latest.parts.map(item=>item.id===target.id?{...item,photos:[...item.photos,photo]}:item)});
    await saveToGallery(photo);setNotice('Zdjecie z aparatu telefonu zapisane w galerii i przypisane do czesci.');
  });}
  async function importPhotos(){await task(async()=>{
    const current=state.current?.capture,target=current?.parts.find(item=>item.id===current.currentPartId);if(!current||!target)return;
    const remaining=40-target.photos.length;if(remaining<1)throw Error('Ta czesc ma juz 40 zdjec.');
    if(!(await requestGallery()).granted)throw Error('Pozwol zapisac kopie WYST w galerii. Oryginaly pozostana bez zmian.');
    const picked=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:remaining,quality:1,preferredAssetRepresentationMode:ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current});
    if(picked.canceled)return;if(picked.assets.length>remaining)throw Error('Wybrano za duzo zdjec.');
    for(const asset of picked.assets){
      const mime=asset.mimeType||(/\.(heic|heif)$/i.test(asset.fileName||asset.uri)?'image/heic':'image/jpeg');
      const photo=await makePhoto({uri:asset.uri,width:asset.width,height:asset.height,mime},target.id);
      const latest=state.current!.capture;
      if(latest.parts.find(item=>item.id===target.id)?.photos.some(item=>item.sha256===photo.sha256)){discardNewPhoto(photo);continue;}
      persist({...latest,parts:latest.parts.map(item=>item.id===target.id?{...item,photos:[...item.photos,photo]}:item)});
      await saveToGallery(photo);
    }
    setNotice('Kopie WYST zapisane w galerii i przypisane do czesci. Oryginaly nie zostaly zmienione.');
  });}
  function choosePart(id:string){if(blocked||!capture)return;try{persist({...state.current!.capture,currentPartId:id});}catch(error){setError((error as Error).message);}}
  function nextPart(){if(blocked||!part||!capture)return;const position=capture.parts.findIndex(item=>item.id===capture.currentPartId);if(position<capture.parts.length-1){choosePart(capture.parts[position+1].id);return;}if(!part.photos.length&&!part.comment.trim())return;
    if(capture.parts.length>=SESSION_PART_LIMIT){try{const next=newCapture(Crypto.randomUUID(),Crypto.randomUUID());next.name=continuationName(capture.name);persist(next);setNotice(`Poprzednia sesja zachowana. Kontynuujesz: ${next.name}`);void refreshSessions();}catch(error){setError((error as Error).message);}return;}
    const next={id:Crypto.randomUUID(),comment:'',photos:[]};try{persist({...state.current!.capture,parts:[...state.current!.capture.parts,next],currentPartId:next.id});}catch(error){setError((error as Error).message);}}
  function removePhoto(photo:Photo){Alert.alert('Usunac z tej czesci?','Usuniemy przypisanie w aplikacji. Oryginal w galerii telefonu pozostanie.',[{text:'Anuluj',style:'cancel'},{text:'Usun z czesci',style:'destructive',onPress:()=>{if(blocked)return;const current=state.current?.capture;if(current)try{persist({...current,parts:current.parts.map(item=>({...item,photos:item.photos.filter(value=>value.id!==photo.id)}))});}catch(error){setError((error as Error).message);}}}]);}
  async function refreshSessions(){
    if(directoryLock.current)return;directoryLock.current=true;
    try{
      setSessions(mergeSessions(serverSessions.current,repo.list()));
      if(!api){setDirectoryNotice('Offline: widoczne kopie tego telefonu.');return;}
      const directory=await readSessionDirectory(api);
      serverSessions.current=directory.sessions;setDirectoryNotice(directory.notice);
      setSessions(mergeSessions(directory.sessions,repo.list()));
      let recovered=false;
      for(const [id,failure] of failedSync.current)if(failure.offline){failedSync.current.delete(id);recovered=true;}
      if(recovered)setRetryTick(value=>value+1);
    }catch(error){setDirectoryNotice('Nie odswiezono pelnego katalogu: '+(error as Error).message+' Wyswietlono ostatnia liste i kopie telefonu.');}
    finally{directoryLock.current=false;}
  }
  async function openSession(entry:SessionEntry){await task(async()=>{
    if(entry.captureId){
      const id=entry.captureId,local=repo.get(id);
      if(!api){if(local){show(local);setNotice('Offline: otwarto kopie telefonu.');return;}throw Error('Do odczytu sesji potrzebny jest internet i logowanie.');}
      try{const result=await readCaptureSession(repo,api,id);show(result.draft);if(result.warning){failedSync.current.set(id,{revision:result.draft.localRevision,offline:false});setError(result.warning);}}
      catch(error){if(local)show(local);throw error;}
      return;
    }
    if(!entry.workspaceId||!api)throw Error('Podglad sesji komputerowej wymaga internetu i logowania.');
    const path=entry.format==='wystawiacz-beta-session'?'tool-session':'session';
    const result=await api(`/api/workspace/${path}?id=${entry.workspaceId}`);
    setPreview({name:entry.name,rows:workspacePreview(result.payload)});setView('preview');setReady(false);
  });}
  const index=capture?.parts.findIndex(item=>item.id===capture.currentPartId)||0;
  const commentEditor=<View accessibilityLabel="Komentarz z mikrofonem" style={{flexDirection:'row',gap:8,alignItems:'center'}}><TextInput accessibilityLabel="Komentarz czesci" style={[ui.input,{flex:1,minWidth:0,minHeight:48,maxHeight:78}]} multiline editable={!!part&&!blocked} maxLength={6000} value={part?.comment||''} onChangeText={value=>{try{updateComment(value);}catch(error){setError((error as Error).message);}}} placeholder="Komentarz do tej aukcji" placeholderTextColor="#8895a7"/><Pressable accessibilityRole="button" accessibilityLabel={recording?'Zatrzymaj dyktowanie':'Dyktuj komentarz'} accessibilityState={{disabled:busy||!part,selected:recording}} disabled={busy||!part} onPress={()=>void dictate()} style={[styles.microphone,recording&&{backgroundColor:'#9b2525'},(busy||!part)&&ui.disabled]}>{recording?<View style={{width:16,height:16,borderRadius:3,backgroundColor:'#fff'}}/>:<View style={{width:24,height:28,alignItems:'center'}}><View style={{width:10,height:17,borderRadius:7,borderWidth:2,borderColor:'#fff'}}/><View style={{position:'absolute',top:7,width:19,height:15,borderWidth:2,borderTopWidth:0,borderBottomLeftRadius:12,borderBottomRightRadius:12,borderColor:'#fff'}}/><View style={{position:'absolute',top:22,width:2,height:5,backgroundColor:'#fff'}}/><View style={{position:'absolute',bottom:0,width:12,height:2,backgroundColor:'#fff'}}/></View>}</Pressable></View>;
  return <View style={{flex:1,gap:8}}>
    {view==='camera'&&<Row><View style={{flex:1,minWidth:0}}><Text style={ui.text}>Aukcja {capture?index+1:0} / {capture?.parts.length||0}</Text><Text style={ui.small}>{recording?'Dyktowanie...':syncing?'Zapisuje...':draft?.dirty?'Zapis lokalny':'Na serwerze'}</Text></View><Button secondary disabled={blocked} onPress={()=>{setView('settings');setReady(false);void refreshSessions();}}>Opcje</Button></Row>}
    {view!=='camera'&&<Row><Button secondary disabled={blocked} onPress={()=>{setView(view==='preview'?'settings':'camera');setReady(false);}}>Wroc {view==='preview'?'do sesji':'do aparatu'}</Button><Text style={ui.text}>{view==='gallery'?'Zdjecia':view==='preview'?'Tylko odczyt':'Opcje'}</Text></Row>}
    {error!==''&&<Text accessibilityRole="alert" style={ui.error} onPress={()=>setError('')}>{error}</Text>}
    {directoryNotice!==''&&<Text accessibilityRole="alert" style={ui.small}>{directoryNotice}</Text>}
    {view==='preview'&&preview&&<ScrollView contentContainerStyle={{gap:12}}><Text style={ui.heading}>{preview.name}</Text><Text style={ui.small}>Podglad tylko do odczytu. Otwarta sesja aparatu i przypisania zdjec pozostaja bez zmian.</Text>{preview.rows.length===0&&<Text style={ui.small}>Brak zapisanych aukcji.</Text>}{preview.rows.map((row,i)=><View key={i} style={ui.card}><Text style={ui.heading}>{row.title}</Text><Text style={ui.text}>{row.comment||'Brak komentarza'}</Text><Text style={ui.small}>Cena: {row.price||'Brak'} | Status: {row.status||'Brak'}</Text></View>)}</ScrollView>}
    {view==='camera'&&<View style={{flex:1,flexDirection:wide?'row':'column',gap:8}}><View style={{flex:1,gap:8}}>
      {!wide&&commentEditor}
      {!wide&&interim!==''&&<Text style={ui.small} numberOfLines={2}>{interim}</Text>}
      <View style={[styles.camera,wide&&{minHeight:80},settings.cameraMode==='landscape'&&!wide&&{aspectRatio:4/3,flex:0,width:'100%'}]}>
        {cameraPermission?.granted&&active&&visible?<CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} zoom={zoom} flash={facing==='back'&&!torch?(settings.flash||'off'):'off'} enableTorch={facing==='back'&&torch} mode="picture" onCameraReady={()=>setReady(true)} onMountError={error=>setError(error.message)}/>:<Button onPress={()=>void requestCamera()}>Wlacz aparat</Button>}
        {settings.grid&&<View pointerEvents="none" style={StyleSheet.absoluteFill}>{[1,2].map(n=><View key={'v'+n} style={[styles.grid,{left:`${n*100/3}%`,width:1,top:0,bottom:0}]}/>)}{[1,2].map(n=><View key={'h'+n} style={[styles.grid,{top:`${n*100/3}%`,height:1,left:0,right:0}]}/>)}</View>}
        {busy&&<Text style={styles.saving}>Zapisywanie...</Text>}
      </View>
      </View><ScrollView style={wide?{width:'44%',flexGrow:0}:{flexGrow:0}} contentContainerStyle={{gap:8,flexGrow:wide?1:0}} keyboardShouldPersistTaps="handled">
      {wide&&commentEditor}
      {wide&&interim!==''&&<Text style={ui.small}>{interim}</Text>}
      {wide&&<View style={{flex:1}}/>}
      <View accessibilityLabel="Nawigacja aukcji i zdjecia" style={styles.actions}><Button compact secondary disabled={blocked||index<1} onPress={()=>choosePart(capture!.parts[index-1].id)}>Poprzednia</Button><Button compact secondary disabled={blocked||!part} onPress={()=>{setView('gallery');setReady(false);}}>Zdjecia ({part?.photos.length||0})</Button><Button compact secondary disabled={blocked||!part?.photos.length} onPress={()=>part?.photos.length&&removePhoto(part.photos.at(-1)!)}>Usun</Button><Button compact secondary disabled={blocked||!part||index===(capture?.parts.length||0)-1&&!part.photos.length&&!part.comment.trim()} onPress={nextPart}>Nastepna</Button></View>
      <View accessibilityLabel="Migawka na dole" style={styles.shutterBar}><Pressable accessibilityRole="button" accessibilityLabel="Zrob zdjecie" accessibilityState={{disabled:!ready||!part||blocked}} disabled={!ready||!part||blocked} onPress={()=>void takePhoto()} style={[styles.shutter,(!ready||!part||blocked)&&ui.disabled]}><View style={styles.shutterCenter}/></Pressable></View>
      </ScrollView></View>}
    {view==='gallery'&&<ScrollView><Text style={ui.heading}>Zdjecia aukcji {index+1} ({part?.photos.length||0})</Text>{!part?.photos.length&&<Text style={ui.small}>Ta aukcja nie ma jeszcze zdjec.</Text>}
      <Text style={ui.text}>{part?.comment}</Text>{part?.photos.map(photo=><View key={photo.id} style={ui.card}>{photo.uri?<Image source={{uri:photo.uri}} resizeMode="contain" style={{width:'100%',height:300}}/>:<Text style={ui.small}>Oryginal tego zdjecia jest na innym telefonie.</Text>}<Text style={ui.small}>{photo.inGallery?'W galerii telefonu':'Brak lokalnego potwierdzenia galerii'}</Text><Button secondary disabled={blocked} onPress={()=>removePhoto(photo)}>Usun z czesci</Button></View>)}</ScrollView>}
    {view==='settings'&&<ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:14,paddingBottom:24}}>
      <Text style={ui.heading}>Ta czesc</Text><Row><Button secondary disabled={blocked} onPress={()=>setView('gallery')}>Podglad zdjec ({part?.photos.length||0})</Button><Button secondary disabled={blocked||!part?.photos.length} onPress={()=>part?.photos.length&&removePhoto(part.photos.at(-1)!)}>Usun ostatnie</Button></Row>
      <Row><Button secondary disabled={blocked||index<1} onPress={()=>choosePart(capture!.parts[index-1].id)}>Poprzednia czesc</Button><Text style={ui.text}>{index+1} / {capture?.parts.length||0}</Text><Button secondary disabled={blocked||index>=(capture?.parts.length||0)-1} onPress={()=>choosePart(capture!.parts[index+1].id)}>Kolejna zapisana</Button></Row>
      <Text style={ui.small}>{notice}</Text>
      <Text style={ui.heading}>Aparat</Text><Button secondary disabled={blocked||!part} onPress={()=>void systemCamera()}>Otworz aparat telefonu</Button><Text style={ui.small}>Wlasny aparat telefonu ma swoje ustawienia. Ponizsze opcje dotycza podgladu w aplikacji; dostepnosc lampy zalezy od telefonu.</Text><Row>{(['off','auto','on'] as const).map(value=><Button key={value} secondary={(settings.flash||'off')!==value} disabled={blocked||facing==='front'||torch} onPress={()=>changeSettings({flash:value})}>{value==='off'?'Bez lampy':value==='auto'?'Lampa auto':'Lampa wl.'}</Button>)}</Row>
      <Row><Switch accessibilityLabel="Latarka" value={torch} disabled={blocked||facing==='front'} onValueChange={setTorch}/><Text style={ui.text}>Latarka</Text></Row>
      <Row><Button secondary disabled={blocked} onPress={()=>{setFacing(value=>value==='back'?'front':'back');setZoom(0);setTorch(false);}}>Aparat: {facing==='back'?'tylny':'przedni'}</Button></Row>
      <Row><Button secondary disabled={blocked||zoom<=0} onPress={()=>setZoom(value=>Math.max(0,Number((value-0.1).toFixed(1))))}>Zoom -</Button><Text style={ui.text}>{Math.round(zoom*100)}% zakresu</Text><Button secondary disabled={blocked||zoom>=1} onPress={()=>setZoom(value=>Math.min(1,Number((value+0.1).toFixed(1))))}>Zoom +</Button><Button secondary disabled={blocked||zoom===0} onPress={()=>setZoom(0)}>Reset</Button></Row>
      <Row><Switch accessibilityLabel="Siatka kadrowania" value={!!settings.grid} disabled={blocked} onValueChange={grid=>{changeSettings({grid});}}/><Text style={ui.text}>Siatka kadrowania</Text></Row>
      <Text style={ui.heading}>Zdjecia</Text><Text style={ui.small}>Automatyczny zapis do galerii. Tryb automatyczny zachowuje pelne zdjecie aparatu; poziomy przycina srodkowy kadr 4:3, bez obracania zdjecia bokiem.</Text>
      <Row><Button secondary={settings.cameraMode!=='auto'} disabled={blocked} onPress={()=>changeSettings({cameraMode:'auto'})}>Kadr automatyczny</Button><Button secondary={settings.cameraMode!=='landscape'} disabled={blocked} onPress={()=>changeSettings({cameraMode:'landscape'})}>Zawsze poziomo 4:3</Button></Row>
      <Button secondary disabled={blocked||!part} onPress={()=>void importPhotos()}>Dodaj z galerii</Button><Text style={ui.small}>Import tworzy kopie WYST w galerii do dopasowania na komputerze. Oryginalow nie zmieniamy ani nie usuwamy.</Text>
      <Text style={ui.heading}>Sesje</Text><TextInput style={ui.input} accessibilityLabel="Nazwa sesji" value={name} onChangeText={setName} maxLength={120}/>
      <Button secondary disabled={blocked||!capture||!name.trim()} onPress={()=>{try{persist({...state.current!.capture,name:name.trim()});void refreshSessions();}catch(error){setError((error as Error).message);}}}>Zmien nazwe</Button>
      <Row><Button disabled={blocked} onPress={()=>{try{persist(newCapture(Crypto.randomUUID(),Crypto.randomUUID()));void refreshSessions();}catch(error){setError((error as Error).message);}}}>Nowa sesja</Button><Button secondary disabled={blocked} onPress={()=>void refreshSessions()}>Odswiez sesje</Button></Row>
      {sessions.map(item=><Button secondary key={(item.captureId?'capture:':'workspace:')+(item.captureId||item.workspaceId)} disabled={blocked} onPress={()=>void openSession(item)}>{item.captureId===capture?.id?'Otwarta: ':''}{item.name} | {item.badge}</Button>)}
      <Text style={ui.heading}>Zapis automatyczny</Text><Text style={ui.small}>Sesje i teksty zapisuja sie automatycznie na koncie. Offline zachowujemy kopie telefonu. Zdjec nie wysylamy.</Text><Button compact secondary disabled={blocked||syncing} onPress={()=>void synchronize()}>Ponow zapis</Button>
      <Text style={ui.small}>Zdjecia zostaja w galerii. Na komputerze wybierz Z aplikacji, otworz sesje z tego samego konta Wystawiacza i wskaz folder przeniesionych zdjec. Nie trzeba pliku JSON.</Text>
      <Text style={ui.heading}>Dyktowanie</Text><Row><Button secondary={settings.speech!=='local'} disabled={blocked} onPress={()=>changeSettings({speech:'local'})}>Tylko lokalnie</Button><Button secondary={settings.speech!=='system'} disabled={blocked} onPress={()=>changeSettings({speech:'ask'})}>Usluga telefonu</Button></Row><Text style={ui.small}>Tryb lokalny wymaga polskiego modelu w telefonie. Po zgodzie usluga systemowa moze wysylac glos do Google/Apple. Wystawiacz przechowuje tylko tekst, nie nagrywa plikow audio.</Text>
      {part?.audio&&<Text style={ui.small}>Starsze nagranie tej czesci pozostaje powiazane na serwerze. Nowych nagran audio nie tworzymy.</Text>}
      <Text style={ui.heading}>Kopia / przenoszenie zdjec</Text><Button secondary disabled={blocked||!capture} onPress={()=>capture&&void task(()=>shareCapture(capture))}>Udostepnij kopie sesji JSON</Button>
      {capture&&photoBatches(capture).map((batch,i)=><Button secondary key={i} disabled={blocked} onPress={()=>void task(()=>shareCapture(capture,i))}>Udostepnij ZIP {i+1} ({batch.length} zdjec)</Button>)}
      <Text style={ui.small}>Eksport zachowuje oryginalne bajty zdjec i dodaje awaryjny manifest. Usuniecie zdjecia z czesci nie kasuje oryginalu z galerii. Nie kasuj danych aplikacji przed synchronizacja i przeniesieniem oryginalow.</Text>
    </ScrollView>}
  </View>;
}
const styles=StyleSheet.create({camera:{flex:1,minHeight:100,overflow:'hidden',borderRadius:14,backgroundColor:'#1b2635',alignItems:'center',justifyContent:'center'},saving:{color:'#fff',backgroundColor:'#000a',padding:10},actions:{flexDirection:'row',gap:6},grid:{position:'absolute',backgroundColor:'#ffffff66'},microphone:{width:48,height:48,borderRadius:12,backgroundColor:'#17354a',alignItems:'center',justifyContent:'center'},shutterBar:{alignItems:'center',paddingTop:4,paddingBottom:4},shutter:{width:76,height:76,borderRadius:38,borderWidth:3,borderColor:'#fff',alignItems:'center',justifyContent:'center'},shutterCenter:{width:62,height:62,borderRadius:31,backgroundColor:'#fff'}});
