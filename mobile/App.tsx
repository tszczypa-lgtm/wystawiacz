import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, BackHandler, Linking, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { auth } from './src/auth';
import { APP_ORIGIN, createApi, type Identity } from './src/api';
import { importLegacy, openRepository, claimLocal } from './src/repository';
import { CaptureScreen } from './src/CaptureScreen';
import { InventoryScreen } from './src/InventoryScreen';
import { Button, Row, ui } from './src/ui';
import { PrivacyScreen } from './src/PrivacyScreen';
function Workspace(){
  const [identity,setIdentity]=useState<Identity|null>(null),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[tab,setTab]=useState<'home'|'camera'|'inventory'>('home');
  const [login,setLogin]=useState(false),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[authBusy,setAuthBusy]=useState(false),[working,setWorking]=useState(false),[refresh,setRefresh]=useState(0);
  const [unclaimed,setUnclaimed]=useState(0);
  const [privacy,setPrivacy]=useState<'privacy'|'deletion'|null>(null);
  useEffect(()=>{const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(login||tab==='home')return false;if(!working)setTab('home');return true;});return()=>back.remove();},[tab,login,working]);
  useEffect(()=>{void(async()=>{try{await importLegacy();}catch(error){setError((error as Error).message);}try{setIdentity(await auth.restore());}catch(error){setError((error as Error).message);}setLoaded(true);})();},[]);
  const owner=identity?.id||'local';
  const repository=useMemo(()=>loaded?openRepository(owner):null,[loaded,owner,refresh]);
  const api=useMemo(()=>identity?createApi(auth,identity.id):undefined,[identity]);
  useEffect(()=>{if(loaded&&identity&&repository)try{setUnclaimed(openRepository('local').list(identity.id).filter(value=>!repository.get(value.capture.id)&&value.capture.parts.some(part=>part.photos.length||part.comment.trim())).length);}catch(error){setError((error as Error).message);}else setUnclaimed(0);},[loaded,identity,refresh,repository]);
  async function signIn(){
    if(authBusy)return;setAuthBusy(true);setError('');
    try{const user=await auth.login(email,password);setIdentity(user);setTab('home');setLogin(false);try{await createApi(auth,user.id)('/api/account/me');}catch(error){setError((error as Error).message);}}
    catch(error){setError((error as Error).message);}finally{setPassword('');setAuthBusy(false);}
  }
  function signOut(){Alert.alert('Wylogowac z Wystawiacza?','Lokalne sesje i zdjecia nie zostana usuniete. Niewyslane komentarze pozostana na tym koncie. Do ich otwarcia wroc na to samo konto.',[{text:'Anuluj',style:'cancel'},{text:'Wyloguj',onPress:()=>void auth.logout().then(()=>{setIdentity(null);setTab('home');setError('');setLogin(false);}).catch(error=>setError(error.message))}]);}
  function adopt(){
    if(!identity||!repository)return;
    const locals=openRepository('local').list(identity.id).filter(value=>!repository.get(value.capture.id)&&value.capture.parts.some(part=>part.photos.length||part.comment.trim()));if(!locals.length){setError('Brak nieprzypisanych lokalnych sesji.');return;}
    Alert.alert('Przypisac stare sesje?',`Sesje bez logowania (${locals.length}) zostana przypisane wylacznie do konta ${identity.email}. Zdjecia w galerii pozostana bez zmian.`,[{text:'Anuluj',style:'cancel'},{text:'Przypisz do tego konta',onPress:()=>{try{for(const draft of locals)claimLocal(repository,draft.capture.id);setRefresh(value=>value+1);setLogin(false);}catch(error){setError((error as Error).message);}}}]);
  }
  return <SafeAreaView style={ui.screen}><StatusBar style="light"/>
    {tab==='home'?<Text style={ui.heading}>Wystawiacz</Text>:<Row><Button secondary disabled={working} onPress={()=>setTab('home')}>Wroc</Button><Text style={[ui.text,{flex:1,fontWeight:'700'}]}>{tab==='camera'?'Przygotuj aukcje':'Lista czesci'}</Text></Row>}
    {error!==''&&<Text accessibilityRole="alert" style={ui.error} onPress={()=>setError('')}>{error}</Text>}
    {!loaded&&<Text style={ui.text}>Otwieram bezpieczny zapis telefonu...</Text>}
    {loaded&&repository&&<>
      {tab==='home'&&<ScrollView contentContainerStyle={{gap:20,paddingVertical:20}}>
        <View style={ui.card}><Text style={ui.small}>Konto Wystawiacza</Text><Text style={ui.text}>{identity?.email||'Nie zalogowano'}</Text><Button secondary onPress={()=>setLogin(true)}>{identity?'Zarzadzaj kontem':'Zaloguj sie'}</Button></View>
        <View style={[ui.card,{padding:24,gap:12}]}><Text style={ui.heading}>Przygotuj aukcje</Text><Text style={ui.small}>Zdjecia, komentarz i kolejne czesci.</Text><Button onPress={()=>setTab('camera')}>Przygotuj aukcje</Button></View>
        <View style={[ui.card,{padding:24,gap:12}]}><Text style={ui.heading}>Lista czesci</Text><Text style={ui.small}>Wyszukaj czesc lub wycofaj oferte.</Text><Button secondary onPress={()=>identity?setTab('inventory'):setLogin(true)}>Otworz liste czesci</Button></View>
        {identity&&unclaimed>0&&<Button secondary onPress={adopt}>Przypisz stare sesje z telefonu ({unclaimed})</Button>}
        {!identity&&<Text style={ui.small}>Bez logowania mozesz robic zdjecia. Do zapisu na komputerze i listy czesci zaloguj sie tym samym kontem co w Wystawiaczu.</Text>}
        <Button secondary onPress={()=>setPrivacy('privacy')}>Prywatnosc i dane</Button>
        <Button secondary onPress={()=>setPrivacy('deletion')}>Usun konto i dane</Button>
      </ScrollView>}
      <View style={{flex:1,display:tab==='camera'?'flex':'none'}}><CaptureScreen key={owner+refresh} repository={repository} api={api} visible={tab==='camera'&&!login} onBusyChange={setWorking}/></View>
      {identity&&api&&<View style={{flex:1,display:tab==='inventory'?'flex':'none'}}><InventoryScreen key={owner} owner={owner} repository={repository} api={api} visible={tab==='inventory'&&!login} onBusyChange={setWorking}/></View>}
    </>}
    <Modal visible={login} onRequestClose={()=>{if(!authBusy)setLogin(false);}} animationType="slide"><SafeAreaView style={ui.screen}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:14}}>
      <Text style={ui.heading}>Konto Wystawiacza</Text><Text style={ui.text}>To samo konto co na komputerze. Login Allegro lub Ovoko nie jest loginem do tej aplikacji.</Text>
      {identity?<><Text style={ui.text}>{identity.email}</Text><Button secondary disabled={authBusy||working} onPress={adopt}>Przypisz sesje sprzed logowania</Button><Button disabled={authBusy||working} onPress={signOut}>Wyloguj / zmien konto</Button></>:<>
        <TextInput style={ui.input} accessibilityLabel="E-mail Wystawiacza" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email"/>
        <TextInput style={ui.input} accessibilityLabel="Haslo Wystawiacza" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password"/>
        <Button disabled={authBusy} onPress={()=>void signIn()}>{authBusy?'Logowanie...':'Zaloguj'}</Button><Button secondary disabled={authBusy} onPress={()=>void Linking.openURL(APP_ORIGIN+'/login')}>Rejestracja / odzyskanie hasla</Button>
      </>}
      <Button secondary disabled={authBusy||working} onPress={()=>setPrivacy('privacy')}>Polityka prywatnosci</Button>
      <Button secondary disabled={authBusy||working} onPress={()=>setPrivacy('deletion')}>Usun konto i dane</Button>
      {error!==''&&<Text style={ui.error}>{error}</Text>}<Button secondary disabled={authBusy} onPress={()=>setLogin(false)}>Wroc do aplikacji</Button>
      <Text style={ui.small}>Haslo nie jest zapisywane. Dane logowania sa chronione systemowym magazynem telefonu. Wylogowanie nie kasuje lokalnych sesji.</Text>
    </ScrollView></SafeAreaView></Modal>
    <Modal visible={privacy!==null} onRequestClose={()=>setPrivacy(null)} animationType="slide">
      {privacy!==null&&<PrivacyScreen key={privacy} deletion={privacy==='deletion'} email={identity?.email} onClose={()=>setPrivacy(null)}/>}
    </Modal>
  </SafeAreaView>;
}
class WorkspaceBoundary extends Component<{children:ReactNode},{error:string}>{
  state={error:''};
  static getDerivedStateFromError(error:Error){return{error:error.message||'Nie odczytano lokalnych danych.'};}
  render(){return this.state.error?<SafeAreaView style={ui.screen}><Text style={ui.heading}>Nie otwarto sesji</Text><Text style={ui.error}>{this.state.error}</Text><Text style={ui.text}>Nie usuwaj danych aplikacji. Zdjecia w galerii pozostaja bez zmian.</Text><Button onPress={()=>this.setState({error:''})}>Sprobuj ponownie</Button></SafeAreaView>:this.props.children;}
}
export default function App(){return <SafeAreaProvider><WorkspaceBoundary><Workspace/></WorkspaceBoundary></SafeAreaProvider>;}
