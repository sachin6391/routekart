import { useNetworkState } from 'expo-network';

/**
 * False only when the phone says there is no connection or no internet.
 * While the state is still unknown (undefined), we assume online rather than block the rider.
 */
export function useIsOnline(): boolean {
  const { isConnected, isInternetReachable } = useNetworkState();
  return isConnected !== false && isInternetReachable !== false;
}

export const OFFLINE_ACTION_MESSAGE =
  'No internet. Connect to the internet to update this order.\nInternet nahi hai. Internet chalu karke dobara try karo.';
