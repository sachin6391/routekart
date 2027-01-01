import { estimateEta } from './eta.service';

describe('estimateEta', () => {
  it('one degree of longitude on the equator: 111.2 km straight, 144.6 km by road, 434 min', () => {
    // 111.195 km × 1.3 = 144.55 km; at 20 km/h that is 433.7 minutes.
    expect(estimateEta({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toEqual({
      distanceKm: 144.6,
      etaMinutes: 434,
    });
  });

  it('Connaught Place to India Gate (Delhi): about 3.1 km by road, 9 min', () => {
    // Straight line ≈ 2.40 km.
    expect(estimateEta({ lat: 28.6315, lng: 77.2167 }, { lat: 28.6129, lng: 77.2295 })).toEqual({
      distanceKm: 3.1,
      etaMinutes: 9,
    });
  });

  it('never says less than 2 minutes, even at the door', () => {
    expect(estimateEta({ lat: 28.4744, lng: 77.504 }, { lat: 28.4744, lng: 77.504 })).toEqual({
      distanceKm: 0,
      etaMinutes: 2,
    });
  });

  it('1 km away straight is 1.3 km by road: 4 minutes (3.9 rounded)', () => {
    const from = { lat: 28.4744, lng: 77.504 };
    const to = { lat: 28.4744 + 1 / 111.195, lng: 77.504 };
    expect(estimateEta(from, to)).toEqual({ distanceKm: 1.3, etaMinutes: 4 });
  });
});
