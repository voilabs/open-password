import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Card, Muted, Screen } from '../ui/kit';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

export default function Trash() {
  const t = useT();
  const { c } = useTheme();
  const { trash } = useSession();
  return (
    <Screen>
      <Card>
        {trash.length === 0 ? <Muted>{t('empty')}</Muted> : null}
        {trash.map((e) => (
          <Pressable key={e.id} onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.id } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar title={e.title} url={e.urls[0]} icon={e.icon} size={32} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.fg, fontWeight: '600' }}>{e.title}</Text>
              <Muted>{e.deletedAt ? new Date(e.deletedAt).toLocaleString() : ''}</Muted>
            </View>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
