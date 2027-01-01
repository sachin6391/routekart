import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { TrackingSupervisor } from '@/components/tracking-supervisor';
import { colors, font } from '@/lib/theme';

/** Emoji icons: no icon font to load, and they read well at a glance. */
const icon = (emoji: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 26, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>;
  };

export default function TabsLayout() {
  return (
    <>
      <TrackingSupervisor />
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: colors.primary },
          headerTintColor: colors.primaryText,
          headerTitleStyle: { fontSize: font.title, fontWeight: '800' },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: { fontSize: font.small, fontWeight: '700' },
          tabBarStyle: { minHeight: 68, paddingTop: 6 },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: 'Today / Aaj', tabBarLabel: 'Today / Aaj', tabBarIcon: icon('📦') }}
        />
        <Tabs.Screen
          name="profile"
          options={{ title: 'Profile', tabBarLabel: 'Profile', tabBarIcon: icon('👤') }}
        />
      </Tabs>
    </>
  );
}
