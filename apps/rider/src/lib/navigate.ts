import { Alert, Linking } from 'react-native';
import type { Order } from './types';

/**
 * Google Maps turn-by-turn directions from where the phone is to the customer: by the saved pin
 * ([lng, lat]), or by the address text if there is no pin. Opens the Maps app when installed.
 */
export function directionsUrl(order: Order): string {
  const coords = order.customer.location?.coordinates;
  const destination = coords ? `${coords[1]},${coords[0]}` : order.customer.address;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=two-wheeler`;
}

export async function openDirections(order: Order): Promise<void> {
  const url = directionsUrl(order);
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Could not open Maps / Maps khul nahi raha', url);
  }
}
