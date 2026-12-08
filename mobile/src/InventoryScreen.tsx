import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Crypto from 'expo-crypto';
import { combineInventory, emptyCombinedSnapshot, filterCombinedInventory, type CombinedFilter, type CombinedSnapshot } from './combined-inventory';
import { createInventoryLoader } from './inventory-loader';
import { checkWithdrawal, executeWithdrawal, withdrawalPlan, withdrawalConfirmed, type Withdrawal } from './withdrawal';
import type { Repository } from './store';
import type { Api } from './api';
import { Button, Row, ui } from './ui';
const initial:CombinedFilter={allegro:true,ovoko:true,coverage:'all',query:'',priceFrom:'',priceTo:'',allStatuses:false,transfer:'all',lifecycle:'available'};
const states:Record<string,string>={pending:'Przygotowane',prepared:'Przygotowane',running:'W toku / niepotwierdzone',submitted:'Wyslane, czeka na potwierdzenie',done:'Potwierdzone',uncertain:'Niepewny wynik - sprawdz portal',not_requested:'Bez zmian'};
export function InventoryScreen({api,owner,repository:repo,visible,onBusyChange}:{api:Api;owner:string;repository:Repository;visible:boolean;onBusyChange:(busy:boolean)=>void}){
  const loader=useMemo(()=>createInventoryLoader(api,owner),[api,owner]);
  const [snapshot,setSnapshot]=useState<CombinedSnapshot>(emptyCombinedSnapshot),[filter,setFilter]=useState(initial),[page,setPage]=useState(1),[selected,setSelected]=useState(new Set<string>()),[onlySelected,setOnlySelected]=useState(false);
  const [busy,setBusy]=useState(false),[operating,setOperating]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[scope,setScope]=useState('both');
  const [modal,setModal]=useState<'options'|'confirm'|'history'|null>(null),[jobs,setJobs]=useState<Withdrawal[]>([]),[load,setLoad]=useState<{sequence:number;more:boolean}|null>(null);
  const current=useRef(snapshot),initialized=useRef(false),actionLock=useRef(false),stop=useRef(false),foreground=useRef(AppState.currentState==='active');
  useEffect(()=>{current.current=snapshot;},[snapshot]);
  useEffect(()=>{try{setJobs(repo.jobs());}catch(error){setError((error as Error).message);}},[repo]);
  useEffect(()=>{onBusyChange(visible&&operating);return()=>onBusyChange(false);},[operating,visible,onBusyChange]);
  useEffect(()=>{const subscription=AppState.addEventListener('change',next=>{foreground.current=next==='active';if(next!=='active')stop.current=true;});return()=>{subscription.remove();stop.current=true;};},[]);
  useEffect(()=>{if(visible&&!initialized.current){initialized.current=true;setLoad({sequence:1,more:false});}},[visible]);
  useEffect(()=>{
    if(!load||!visible)return;const controller=new AbortController();setBusy(true);setError('');
    void loader(load.more?current.current:undefined,controller.signal,setProgress,{force:load.sequence>1&&!load.more,partial:value=>{if(!controller.signal.aborted)setSnapshot(value);}}).then(value=>{if(!controller.signal.aborted)setSnapshot(value);}).catch(error=>{if(!controller.signal.aborted){setSnapshot(emptyCombinedSnapshot());setError(error.message);}}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return()=>{controller.abort();setBusy(false);};
  },[loader,load,visible]);
  const parts=useMemo(()=>combineInventory(snapshot),[snapshot]);
  const filtered=useMemo(()=>onlySelected?parts.filter(row=>selected.has(row.key)):filterCombinedInventory(parts,filter,snapshot),[parts,filter,snapshot,onlySelected,selected]);
  const selectedRows=parts.filter(row=>selected.has(row.key)&&!row.conflict);
  const rows=filtered.slice(0,page*20),complete=snapshot.allegroComplete&&snapshot.ovokoComplete;
  function reload(more=false){if(operating)return;setSelected(new Set());setPage(1);if(!more)setSnapshot(emptyCombinedSnapshot());setLoad(value=>({sequence:(value?.sequence||0)+1,more}));}
  function saveItem(item:Withdrawal){const latest=repo.jobs(),index=latest.findIndex(value=>value.id===item.id);if(index<0)latest.push(item);else latest[index]=item;repo.saveJobs(latest);setJobs(latest);}
  async function check(item:Withdrawal){if(actionLock.current)return;actionLock.current=true;setOperating(true);setError('');try{saveItem(await checkWithdrawal(item,api));}catch(error){setError((error as Error).message);}finally{actionLock.current=false;setOperating(false);}}
  async function run(){
    if(actionLock.current||!snapshot.admin||busy||!selectedRows.length)return;
    let plan:Withdrawal[];
    try{
      plan=withdrawalPlan(selectedRows,scope,()=>Crypto.randomUUID(),repo.jobs());
      const history=repo.jobs(),pending=history.filter(item=>!withdrawalConfirmed(item)),completed=history.filter(withdrawalConfirmed).slice(-400);
      repo.saveJobs([...completed,...pending,...plan]);setJobs(repo.jobs());
    }catch(error){setError((error as Error).message);return;}
    actionLock.current=true;stop.current=false;setOperating(true);setError('');setModal('history');
    try{
      for(let index=0;index<plan.length;index++){
        if(stop.current||!foreground.current)break;
        await executeWithdrawal(plan[index],api,saveItem,()=>!stop.current&&foreground.current);
        if(index<plan.length-1&&!stop.current)await new Promise(resolve=>setTimeout(resolve,6250));
      }
    }catch(error){setError((error as Error).message);}finally{actionLock.current=false;setOperating(false);setSelected(new Set());setProgress('Po operacji odswiez liste. Niepewne wyniki sprawdz w Historii, bez ponawiania wysylki.');}
  }
  function resume(item:Withdrawal){Alert.alert('Wykonac przygotowane wycofanie?',item.name,[{text:'Anuluj',style:'cancel'},{text:'Potwierdz wycofanie',style:'destructive',onPress:()=>void(async()=>{
    if(actionLock.current)return;actionLock.current=true;setOperating(true);stop.current=false;
    try{await executeWithdrawal(item,api,saveItem,()=>foreground.current&&!stop.current);}catch(error){setError((error as Error).message);}finally{actionLock.current=false;setOperating(false);}
  })()}]);}
  return <View style={{flex:1,minHeight:0,gap:6}}>
    <View style={{flexDirection:'row',gap:8}}><TextInput accessibilityLabel="Szukaj czesci" placeholder="Numer lub nazwa czesci" placeholderTextColor="#8895a7" style={[ui.input,{flex:1,minWidth:0}]} maxLength={100} value={filter.query} editable={!operating} onChangeText={query=>{setFilter(value=>({...value,query}));setPage(1);setOnlySelected(false);}}/><Button secondary disabled={operating} onPress={()=>setModal('options')}>Opcje</Button></View>
    <Text style={ui.small} numberOfLines={1}>{busy?progress:`${filtered.length} czesci${onlySelected?' · zaznaczone':''}${!filter.allegro?' · Ovoko':!filter.ovoko?' · Allegro':''}${!complete?' · lista niepelna':''}`}</Text>
    {error!==''&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}{snapshot.errors.map(message=><Text key={message} style={ui.error}>{message}</Text>)}
    <FlatList accessibilityLabel="Lista czesci" data={rows} keyExtractor={row=>row.key} style={{flex:1,minHeight:0}} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" refreshing={busy} onRefresh={()=>reload()} onEndReached={()=>{if(rows.length<filtered.length)setPage(value=>value+1);}} onEndReachedThreshold={0.4} renderItem={({item:row})=><Pressable accessibilityRole="checkbox" accessibilityLabel={`Zaznacz ${row.name}`} accessibilityState={{checked:selected.has(row.key),disabled:operating||row.conflict}} disabled={operating||row.conflict} onPress={()=>setSelected(old=>{const next=new Set(old);next.has(row.key)?next.delete(row.key):next.add(row.key);return next;})} style={[ui.card,{padding:9,gap:3,marginBottom:5,borderColor:selected.has(row.key)?'#ff6500':'#314153'}]}>
      <View style={{flexDirection:'row',gap:9,alignItems:'center'}}><Text style={ui.text}>{selected.has(row.key)?'[X]':'[ ]'}</Text>{row.image?.startsWith('https://')&&<Image source={{uri:row.image}} style={{width:52,height:52,borderRadius:6}} resizeMode="cover"/>}<View style={{flex:1,minWidth:0,gap:3}}><Text style={[ui.text,{fontWeight:'700'}]} numberOfLines={2}>{row.name}</Text>
      <Text style={ui.small} numberOfLines={1}>{row.ovoko?.manufacturerCode||row.allegro?.externalId||''}{row.allegro?` · Allegro ${row.allegro.price?.amount||''} ${row.allegro.price?.currency||''}`:''}{row.ovoko?` · Ovoko ${row.ovoko.price||''}`:''}</Text></View></View>
      {row.conflict&&<Text style={ui.error}>Niejednoznaczne powiazanie - sprawdz w pelnym panelu. Wycofywanie zablokowane.</Text>}
    </Pressable>} ListEmptyComponent={!busy?<Text style={ui.text}>Brak dopasowan w odczytanej czesci listy.</Text>:undefined} ListFooterComponent={<View style={{gap:8,paddingVertical:12}}>{rows.length<filtered.length&&<Button secondary disabled={operating} onPress={()=>setPage(value=>value+1)}>Pokaz kolejne</Button>}{!complete&&<Button secondary disabled={busy||operating} onPress={()=>reload(true)}>Wczytaj dalsze czesci</Button>}</View>}/>
    {selectedRows.length>0&&<View style={{flexDirection:'row',gap:8}}><Button secondary disabled={operating} onPress={()=>setSelected(new Set())}>Anuluj</Button><View style={{flex:1}}><Button disabled={!snapshot.admin||busy||operating||selectedRows.length>200} onPress={()=>{setError('');setScope('both');setModal('confirm');}}>Wycofaj zaznaczone ({selectedRows.length})</Button></View></View>}
    <Modal visible={modal!==null} onRequestClose={()=>{if(!operating)setModal(null);}} animationType="slide"><SafeAreaView style={ui.screen}><Text style={ui.heading}>{modal==='options'?'Opcje listy':modal==='confirm'?'Wycofanie wybranych':'Historia operacji'}</Text>
      {error!==''&&<Text style={ui.error}>{error}</Text>}
      {modal==='options'?<ScrollView contentContainerStyle={{gap:16}}><Text style={ui.text}>Pokaz oferty</Text><Row>{[['both','Wszystkie'],['allegro','Allegro'],['ovoko','Ovoko']].map(([value,label])=><Button secondary={(value!=='ovoko')!==filter.allegro||(value!=='allegro')!==filter.ovoko} key={value} onPress={()=>{setFilter(old=>({...old,allegro:value!=='ovoko',ovoko:value!=='allegro'}));setPage(1);}}>{label}</Button>)}</Row><Button secondary onPress={()=>{setOnlySelected(value=>!value);setPage(1);setModal(null);}}>{onlySelected?'Pokaz wszystkie':'Pokaz zaznaczone'} ({selected.size})</Button><Button secondary disabled={busy} onPress={()=>{reload();setModal(null);}}>Odswiez liste</Button><Button secondary onPress={()=>setModal('history')}>Historia operacji</Button><Text style={ui.small}>Wczytano {parts.length} czesci.{!complete?' Lista niepelna. Wyszukiwanie obejmuje wczytane pozycje.':''} Przeciagnij liste w dol, aby odswiezyc. Dotknij czesci, aby zaznaczyc do wycofania.</Text></ScrollView>:modal==='confirm'?<><Text style={ui.text}>Zaznaczono {selectedRows.length} czesci. Wycofanie zatrzyma oferty na wybranych portalach, nie usuwa zdjec.</Text><Row>{[['both','Oba portale'],['allegro','Tylko Allegro'],['ovoko','Tylko Ovoko']].map(([value,label])=><Button secondary={scope!==value} key={value} onPress={()=>setScope(value)}>{label}</Button>)}</Row><ScrollView>{selectedRows.map(row=><Text style={ui.text} key={row.key}>{row.name}</Text>)}</ScrollView><Button disabled={operating||busy} onPress={()=>void run()}>Potwierdz wycofanie</Button></>:<ScrollView>{[...jobs].reverse().map(item=><View key={item.id} style={ui.card}><Text style={ui.text}>{item.name}</Text><Text style={ui.small}>{item.job?`Allegro: ${states[item.job.allegro]||item.job.allegro} / Ovoko: ${states[item.job.ovoko]||item.job.ovoko}`:item.phase==='new'?'Nie wyslano':'Wynik do sprawdzenia'}</Text>{item.error&&<Text style={ui.error}>{item.error}</Text>}<Button secondary disabled={operating||item.phase==='new'} onPress={()=>void check(item)}>Sprawdz wynik bez ponawiania</Button>{item.phase==='prepared'&&<Button disabled={operating} onPress={()=>resume(item)}>Wykonaj przygotowane</Button>}</View>)}</ScrollView>}
      {operating&&<Button secondary onPress={()=>{stop.current=true;}}>Zatrzymaj po biezacej</Button>}<Button secondary disabled={operating} onPress={()=>setModal(null)}>Zamknij</Button>
      <Text style={ui.small}>Wyniki niepewne sprawdzamy bez powtarzania wysylki. Po utracie sieci niczego nie wykonujemy automatycznie po jej powrocie.</Text>
    </SafeAreaView></Modal>
  </View>;
}
