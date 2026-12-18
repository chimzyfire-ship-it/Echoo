import { TourPressable, TourLayer, useWalkthrough } from '@/src/components/first-use/walkthrough';
import { Modal, View, Text, Pressable, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors as C, Fonts as F } from '../theme/tokens';
import type { Filters } from './model';

export function FilterSheet({value,change,close,uk,count,origin}:{value:Filters;change:(f:Filters)=>void;close:()=>void;uk:boolean;count:number;origin:string}) {
  const touring = !!useWalkthrough()?.step;
  const inset = useSafeAreaInsets();
  const chip = (label:string,press:()=>void,on=false) => <TourPressable tour={label.startsWith('Show ') ? 'filters-close' : undefined} key={label} accessibilityRole="button" accessibilityState={{selected:on}} onPress={press}
    style={{backgroundColor:on?C.peach:C.glassPill,paddingHorizontal:15,minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:24}}>
    <Text style={{fontFamily:F.uiSemiBold,fontSize:15,color:on?C.inkDark:C.ink}}>{label}</Text></TourPressable>;
  function group(title:string,key:keyof Filters,labels:string[],values:(number|string|boolean)[]=labels){
    return <View style={{gap:10}}><Text style={{fontFamily:F.display,fontSize:19,color:C.ink}}>{title}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>{labels.map((label,i)=>{
        const on = value[key]===values[i];
        return chip(label,()=>change({...value,[key]:on?undefined:values[i]}),on);
      })}</View></View>
  }
  const distances=[1,5,10,25];
  return <Modal transparent animationType="slide" onRequestClose={touring ? () => {} : close}>
      <TourLayer name="filters-sheet">
    <View style={{flex:1,backgroundColor:'#0009',justifyContent:'flex-end'}}>
      <Pressable style={{flex:1}} onPress={close} accessibilityLabel="Close filters"/>
      <View style={{maxHeight:'85%',padding:20,paddingBottom:inset.bottom+18,gap:15,backgroundColor:C.background,borderTopLeftRadius:28,borderTopRightRadius:28}}>
        <ScrollView contentContainerStyle={{gap:18}}>
          <Text style={{fontFamily:F.display,fontSize:26,color:C.ink}}>Filter loaded places</Text>
          {group('Distance from '+origin,'radius',distances.map(n=>n+(uk?' mi':' km')),distances.map(n=>n*(uk?1609.344:1000)))}
          {group('Price','budget',['Free','Affordable','Moderate','Premium'],[0,1,2,3])}
          {group('Hours','hours',['Open now','Open late'])}
          {group('Ideas for','vibe',['Family','Groups','Solo','Date night'])}
          {group('Rating','rated',['4 stars & up'],[true])}
          <Text style={{color:C.textSecondary}}>Price, hours and rating filters exclude unknowns. Open late means a reported closing time of 10 pm or later. Outing ideas use venue categories.</Text>
        </ScrollView>
        <View style={{flexDirection:'row',gap:12}}>{chip('Reset',()=>change({}))}{chip('Show '+count+' places',close,true)}</View>
      </View>
    </View>
  </TourLayer>
    </Modal>
}
