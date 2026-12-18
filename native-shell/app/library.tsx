import { TourPressable } from '@/src/components/first-use/walkthrough';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import type { DiscoveryCard } from '@/src/models';
import { useAuth } from '@/src/providers/auth-provider';
import { useLibrary } from '@/src/maps/saved';
import { EditorialPlaceCard } from '@/src/components/editorial-place-card';
import { cachePlace, getCachedPlace } from '@/src/services/place-cache';
import { edgeRequest, mapCard } from '@/src/services/api';
import { Colors as C, Fonts as F } from '@/src/theme/tokens';

export default function Library(){
  const router = useRouter();
  const {user} = useAuth();
  const library = useLibrary();
  const insets = useSafeAreaInsets();
  const [kind,setKind] = useState<'saved'|'liked'>('saved');
  const [collection,filter] = useState('');
  const [page,move] = useState(0);
  const [editing,edit] = useState('');
  const [name,rename] = useState('');
  const rows = library.data?.rows.filter(r=> r.kind===kind) ?? [];
  const collections = [...new Set(rows.map(r=>r.collection).filter(Boolean))];
  const filtered = collection && collections.includes(collection) ? rows.filter(r=>r.collection===collection) : rows;
  const start = Math.min(page, Math.max(0,Math.floor((filtered.length-1)/6))) * 6;
  const section = filtered.slice(start,start+6);
  const missing = section.map(r=>r.place_id).filter(id=>!getCachedPlace(id));
  const fresh = useQuery({
    queryKey:['saved-details',user?.id,missing], enabled:!!user && missing.length>0 && !library.data?.pending.length,
    retry:false, staleTime:120000,
    queryFn:async({signal})=>{
      const result = await edgeRequest<{cards:Record<string,unknown>[]}>('explore-search',{body:{libraryIds:missing},signal});
      return result.cards.map(mapCard).filter((c):c is DiscoveryCard=>!!c);
    }
  });
  const button = (label:string,press:()=>void,active=false) =>
    <TourPressable tour={label === 'Liked' ? 'liked' : undefined} key={label} accessibilityRole="button" onPress={press} style={{borderRadius:22,paddingHorizontal:15,minHeight:44,justifyContent:'center',backgroundColor:active?C.peach:C.glassPill}}>
      <Text style={{fontFamily:F.uiSemiBold,color:active?C.inkDark:C.ink}}>{label}</Text>
    </TourPressable>;
  const row = {flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8} as const;
  return <View style={{flex:1,paddingTop:insets.top+10,paddingHorizontal:20,backgroundColor:C.background}}>
    <View style={[row,{marginBottom:16}]}>
      <Text style={{flex:1,fontFamily:F.display,fontSize:28,color:C.ink}}>Your places</Text>
      <TourPressable tour="library-close" accessibilityLabel="Close your places" accessibilityRole="button" style={{padding:12}} onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')}><X color={C.ink}/></TourPressable>
    </View>
    <FlatList data={section} keyExtractor={r=>r.kind+r.place_id} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets refreshing={library.isRefetching} onRefresh={()=>void library.refetch()}
      contentContainerStyle={{gap:20,paddingBottom:insets.bottom+40}} ListHeaderComponent={<View style={{gap:12}}>
        <View style={row}>{(['saved','liked'] as const).map(k=>button(k==='saved'?'Saved':'Liked',()=>{setKind(k);filter('');move(0);edit('');},kind===k))}</View>
        {collections.length ? <View style={row}>{['',...collections].map(k=>button(k||'All places',()=>{filter(k);move(0);},collection===k))}</View> : null}
        {library.data?.offline || library.isError ? <Text style={{color:C.peach}}>Sync unavailable. Pull down to retry.</Text> : null}
        {fresh.isError ? button('Retry missing places',()=>void fresh.refetch()) : null}
        {fresh.isFetching || library.isPending ? <ActivityIndicator color={C.peach}/> : null}
      </View>}
      ListEmptyComponent={library.isPending?undefined:<Text style={{color:C.textSecondary}}>{kind==='saved'?'Bookmark a place to keep it here.':'Tap a heart on a place to find it here.'}</Text>}
      renderItem={({item})=>{
        const place=getCachedPlace(item.place_id) ?? fresh.data?.find(c=>(c.canonicalId||c.id)===item.place_id);
        if (!place) return fresh.isFetching ? null : <View style={row}><Text style={{color:C.textSecondary}}>Place unavailable</Text>{button('Remove',()=>library.edit(item,true))}</View>;
        return <View style={{gap:8}}>
          <EditorialPlaceCard featured place={{...place,distanceMeters:null}} onPress={()=>{cachePlace({...place,distanceMeters:null});router.push({pathname:'/place/[id]',params:{id:item.place_id}});}}/>
          {kind==='saved'? editing===item.place_id ? <View style={row}>
            <TextInput maxLength={60} autoFocus accessibilityLabel="Collection name" placeholder="Collection name" placeholderTextColor={C.textSecondary} value={name} onChangeText={rename} style={{flex:1,minHeight:44,color:C.ink}}/>
            {button('Cancel',()=>edit(''))}
            {button('Done',()=>{library.edit({...item,collection:name.trim()},false);edit('');filter('');},true)}
          </View> : <View style={row}>{button(item.collection || '+ Collection',()=>{edit(item.place_id);rename(item.collection);})}</View> : null}
        </View>;
      }}
      ListFooterComponent={<View style={row}>{start>0?button('Previous',()=>move(start/6-1)):null}{start+6<filtered.length?button('Next',()=>move(start/6+1)):null}</View>}/>
  </View>
}
