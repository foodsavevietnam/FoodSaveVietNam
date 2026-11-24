import { haversineM } from "../core/geo/distance";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface GeoBounds {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

const KM_PER_LATITUDE_DEGREE = 111.32;

const toRadians = (degree: number): number => degree * (Math.PI / 180);

export const isValidCoordinate = (value: unknown, min: number, max: number): value is number => {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
};

export const isValidCoordinates = (coordinates: { latitude?: number | undefined; longitude?: number | undefined }): coordinates is Coordinates => {
  return isValidCoordinate(coordinates.latitude, -90, 90) && isValidCoordinate(coordinates.longitude, -180, 180);
};

export const distanceKmBetween = (from: Coordinates, to: Coordinates): number => {
  return haversineM(
    { lat: from.latitude, lng: from.longitude },
    { lat: to.latitude, lng: to.longitude }
  ) / 1000;
};

export const roundDistanceKm = (distanceKm: number): number => {
  return Math.round(distanceKm * 100) / 100;
};

export const formatDistanceText = (distanceKm: number): string => {
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)}m`;
  return `${Math.round(distanceKm * 10) / 10}km`;
};

export const geoBoundingBox = (center: Coordinates, radiusKm: number): GeoBounds => {
  const latitudeDelta = radiusKm / KM_PER_LATITUDE_DEGREE;
  const longitudeDelta = radiusKm / (KM_PER_LATITUDE_DEGREE * Math.max(Math.cos(toRadians(center.latitude)), 0.01));

  return {
    minLatitude: center.latitude - latitudeDelta,
    maxLatitude: center.latitude + latitudeDelta,
    minLongitude: center.longitude - longitudeDelta,
    maxLongitude: center.longitude + longitudeDelta
  };
};
