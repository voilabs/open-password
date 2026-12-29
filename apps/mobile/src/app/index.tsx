import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

export default function Gate() {
  const { status, firstSync } = useSession();
  const { c } = useTheme();
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }
  if (status === 'setup') return <Redirect href="/setup" />;
  if (status === 'locked') return <Redirect href="/lock" />;
  if (firstSync) return <Redirect href="/first-sync" />;
  return <Redirect href="/(tabs)" />;
}
