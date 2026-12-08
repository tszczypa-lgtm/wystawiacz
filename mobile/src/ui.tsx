import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
export function Button({children,onPress,disabled=false,secondary=false,compact=false}:{children:ReactNode;onPress:()=>void;disabled?:boolean;secondary?:boolean;compact?:boolean}){
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[ui.button,secondary&&ui.secondary,compact&&{flex:1,minWidth:0,paddingHorizontal:3},disabled&&ui.disabled]}><Text numberOfLines={compact?1:undefined} style={[ui.buttonText,compact&&{fontSize:12}]}>{children}</Text></Pressable>;
}
export function Row({children}:{children:ReactNode}){return <View style={ui.row}>{children}</View>;}
export const ui=StyleSheet.create({
  screen:{flex:1,backgroundColor:'#0c1118',padding:12,gap:8},row:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center'},
  text:{color:'#e5eaf2',fontSize:14},small:{color:'#b7c2d0',fontSize:12},heading:{color:'#ff8536',fontSize:20,fontWeight:'700'},
  input:{color:'#fff',backgroundColor:'#182331',padding:12,borderRadius:10,minHeight:46,fontSize:16},
  button:{paddingHorizontal:12,paddingVertical:12,minHeight:46,borderRadius:10,backgroundColor:'#ad4400',alignItems:'center',justifyContent:'center'},
  secondary:{backgroundColor:'#17354a'},buttonText:{color:'#fff',fontWeight:'700',fontSize:14},disabled:{opacity:0.4},
  card:{padding:12,borderRadius:12,borderWidth:1,borderColor:'#314153',gap:8,marginBottom:8},error:{color:'#ffd077',fontSize:13},
});
