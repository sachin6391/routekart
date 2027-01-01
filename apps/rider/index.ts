// App entry. The background location task must be defined before anything else runs: when
// Android starts the app in the background only to deliver locations, no screen is mounted.
import './src/lib/tracking/task';
import './src/lib/tracking/duty';
import 'expo-router/entry';
