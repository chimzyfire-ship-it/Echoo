import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowUp, ChevronLeft, Ellipsis } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { randomUUID } from 'expo-crypto';
import { history, left, type Connection } from '../services/linkup';
import { supabase } from '../services/supabase';
import { Colors as C } from '../theme/tokens';
import { Button, s } from './ui';

export function Chat({
  item,
  owner,
  now,
  close,
  options,
}: {
  item: Connection;
  owner: string;
  now: number;
  close: () => void;
  options: () => void;
}) {
  const id = item.conversationId!,
    insets = useSafeAreaInsets();
  const [limit, more] = useState(50),
    [draft, edit] = useState(''),
    [sending, busy] = useState(false),
    [error, fail] = useState('');
  const lock = useRef(false),
    retry = useRef<{ id: string; body: string } | null>(null);
  const messages = useQuery({
    queryKey: ['linkup-chat', owner, id, limit],
    queryFn: ({ signal }) => history(id, limit, signal),
    refetchInterval: 20000,
    gcTime: 0,
    retry: false,
  });
  const refresh = messages.refetch;
  useEffect(() => {
    const channel = supabase
      .channel('linkup-chat:' + id)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'linkup_messages', filter: 'conversation_id=eq.' + id },
        () => void refresh({ cancelRefetch: false }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, refresh]);
  const ended = messages.data === null || Date.parse(item.expiresAt) <= now;
  async function send() {
    const body = draft.trim();
    if (lock.current || !body || ended || !messages.data || Date.parse(item.expiresAt) <= Date.now()) return;
    lock.current = true;
    busy(true);
    fail('');
    try {
      if (retry.current?.body !== body) retry.current = { id: randomUUID(), body };
      const { error } = await supabase
        .from('linkup_messages')
        .insert({ id: retry.current.id, conversation_id: id, sender_id: owner, body });
      if (error && error.code !== '23505') throw error;
      edit('');
      retry.current = null;
      await refresh();
    } catch {
      fail('Couldn’t confirm delivery. Tap send to retry.');
    } finally {
      lock.current = false;
      busy(false);
    }
  }
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <KeyboardAvoidingView
        style={[s.page, { padding: 16, paddingBottom: Math.max(16, insets.bottom), gap: 12 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={s.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close chat" onPress={close} style={s.icon}>
            <ChevronLeft size={22} color={C.ink} />
          </Pressable>
          <View style={s.copy}>
            <Text style={s.name} numberOfLines={1}>
              {item.peer.displayName}
            </Text>
            <Text style={s.hint}>{left(item.expiresAt, now)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Report, block or end chat"
            onPress={options}
            style={s.icon}
          >
            <Ellipsis size={22} color={C.ink} />
          </Pressable>
        </View>
        {messages.isPending ? (
          <ActivityIndicator color={C.peach} />
        ) : ended ? (
          <Text style={s.body}>This chat has ended.</Text>
        ) : messages.isError ? (
          <Button quiet label="Retry messages" onPress={() => void refresh()} />
        ) : (
          <>
            {messages.data?.length === 0 && (
              <Text style={s.body}>You both said yes. Say hello and agree on a public meeting spot.</Text>
            )}
            <FlatList
              inverted
              data={messages.data ?? []}
              keyExtractor={(m) => m.id}
              keyboardShouldPersistTaps="handled"
              ListFooterComponent={
                messages.data?.length === limit ? (
                  <Button quiet label="Earlier messages" onPress={() => more(limit + 50)} />
                ) : undefined
              }
              renderItem={({ item: m }) => {
                const mine = m.sender_id === owner;
                return (
                  <View
                    style={{
                      alignSelf: mine ? 'flex-end' : 'flex-start',
                      maxWidth: '85%',
                      marginVertical: 5,
                      padding: 13,
                      borderRadius: 20,
                      backgroundColor: mine ? C.peach : C.glassPill,
                    }}
                  >
                    <Text selectable style={[s.body, { fontSize: 17, color: mine ? C.inkDark : C.ink }]}>
                      {m.body}
                    </Text>
                    <Text style={[s.body, { fontSize: 12, color: mine ? C.inkDarkSecondary : C.textSecondary }]}>
                      {new Date(m.created_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                    </Text>
                  </View>
                );
              }}
            />
            {!!error && <Text style={s.error}>{error}</Text>}
            <View style={[s.row, { backgroundColor: C.glassPill, borderRadius: 26, padding: 6, paddingLeft: 17 }]}>
              <TextInput
                accessibilityLabel="Message"
                placeholder="Message"
                placeholderTextColor={C.textMuted}
                editable={!sending}
                style={[s.input, { maxHeight: 110 }]}
                multiline
                maxLength={1000}
                value={draft}
                onChangeText={edit}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send message"
                disabled={sending || !draft.trim()}
                onPress={send}
                style={[s.icon, { backgroundColor: C.peach, opacity: draft.trim() ? 1 : 0.45 }]}
              >
                {sending ? <ActivityIndicator color={C.inkDark} /> : <ArrowUp size={22} color={C.inkDark} />}
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
