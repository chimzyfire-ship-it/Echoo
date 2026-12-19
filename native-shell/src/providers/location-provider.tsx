import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { EchooLocation, Market } from '@/src/models';
import {
  DEFAULT_LOCATION,
  FEATURED_MARKETS,
  manualMunicipalityLocation,
  marketKey,
  marketLocation,
} from '@/src/services/location';
import { edgeRequest, resolveLocationContext } from '@/src/services/api';
import { bounded, deviceLocation, DeviceLocationError } from '@/src/services/device-location';

type LocationContextValue = {
  location: EchooLocation;
  isResolving: boolean;
  error: string | null;
  needsSettings: boolean;
  chooseMunicipality: (city: string | Market) => boolean;
  useDeviceLocation: () => Promise<boolean>;
};
const STORAGE_KEY = 'echoo:location:city:v1';
const LocationContext = createContext<LocationContextValue | null>(null);

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useState<EchooLocation>(DEFAULT_LOCATION);
  const [isResolving, setIsResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSettings, setNeedsSettings] = useState(false);
  const locationRequest = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const fallback = useRef(DEFAULT_LOCATION);
  const wantsDevice = useRef(false);
  const lastAttempt = useRef(0);
  const writes = useRef(Promise.resolve());

  function saveCity(city: string) {
    // Serialize writes so a slow earlier save cannot replace the latest choice.
    writes.current = writes.current.then(() => AsyncStorage.setItem(STORAGE_KEY, city)).catch(() => {});
  }

  function cancel() {
    locationRequest.current += 1;
    controller.current?.abort();
    controller.current = null;
    setIsResolving(false);
  }

  function chooseMunicipality(city: string | Market) {
    const nextLocation = typeof city === 'string' ? manualMunicipalityLocation(city) : marketLocation(city);
    if (!nextLocation) {
      setError('Select a town or city in Canada, the UK or the USA.');
      return false;
    }
    cancel();
    wantsDevice.current = false;
    fallback.current = nextLocation;
    setError(null);
    setNeedsSettings(false);
    setLocation(nextLocation);
    if (typeof city === 'string') saveCity(city);
    else if (FEATURED_MARKETS.includes(city) || city.censusId) saveCity(marketKey(city));
    // Save a manual town name only. Resolve its centre again instead of persisting
    // GPS or coordinates from a postcode lookup.
    else if (!/\d/.test(city.name) && city.name.length + city.region.length < 98)
      saveCity(JSON.stringify([city.country, city.name, city.region]));
    else writes.current = writes.current.then(() => AsyncStorage.removeItem(STORAGE_KEY)).catch(() => {});
    return true;
  }

  async function useDeviceLocation(prompt = true) {
    cancel();
    const request = locationRequest.current;
    const abort = new AbortController();
    controller.current = abort;
    wantsDevice.current = true;
    lastAttempt.current = Date.now();
    setIsResolving(true);
    setError(null);
    setNeedsSettings(false);
    try {
      const position = await deviceLocation({ prompt, signal: abort.signal });
      if (request !== locationRequest.current) return false;
      const context = await bounded(
        resolveLocationContext(
          {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: position.coords.accuracy ?? undefined,
          },
          abort.signal,
        ),
        abort.signal,
      );
      if (request !== locationRequest.current) return false;
      if (!context.supported) throw new Error(context.message || 'Select a location in Canada, the UK or the USA.');
      setLocation({
        mode: 'gps',
        market: context.market,
        city: context.municipality || context.market?.name || 'Near you',
        label: context.label || context.market?.name || 'Near you',
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracyMeters: context.accuracyMeters ?? position.coords.accuracy ?? undefined,
      });
      // Save only a verified selectable city, never device coordinates or GPS consent.
      const city =
        !context.market || (context.market.country === 'CA' && context.market.region === 'Ontario')
          ? manualMunicipalityLocation(context.municipality || '')
          : null;
      if (city && !city.market) {
        fallback.current = city;
        saveCity(city.city);
      }
      return true;
    } catch (nextError) {
      if (request !== locationRequest.current) return false;
      setLocation(fallback.current);
      setNeedsSettings(
        nextError instanceof DeviceLocationError && ['permission', 'services'].includes(nextError.code),
      );
      setError(
        nextError instanceof Error
          ? nextError.message
          : 'Could not find your location. Try again or choose a city.',
      );
      return false;
    } finally {
      abort.abort();
      if (request === locationRequest.current) {
        controller.current = null;
        setIsResolving(false);
      }
    }
  }

  useEffect(() => {
    let mounted = true;
    const initialRequest = locationRequest.current;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then(async (city) => {
        if (!mounted || locationRequest.current !== initialRequest) return;
        // A starting suggestion only. Never request device location on launch.
        if (city?.startsWith('[')) {
          const [country, name, region] = JSON.parse(city);
          if (!['GB', 'CA', 'US'].includes(country) || typeof name !== 'string' || typeof region !== 'string') return;
          const { choices } = await edgeRequest<{ choices: Market[] }>('location-context', {
            body: { country, lookup: name + ', ' + region },
          });
          if (!mounted || locationRequest.current !== initialRequest) return;
          const match = choices.find((m) => m.name === name && m.country === country && m.region === region);
          if (match) {
            fallback.current = marketLocation(match);
            setLocation(fallback.current);
          } else setError('Select your town again to refresh this location.');
          return;
        }
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const suggestions: Record<string, string> = {
          'America/New_York': 'US:New York:New York',
          'America/Chicago': 'US:Illinois:Chicago',
          'America/Denver': 'US:Colorado:Denver',
          'America/Phoenix': 'US:Arizona:Phoenix',
          'America/Los_Angeles': 'US:California:Los Angeles',
          'America/Anchorage': 'US:Alaska:Anchorage',
          'Pacific/Honolulu': 'US:Hawaii:Honolulu',
          'America/Puerto_Rico': 'US:Puerto Rico:San Juan',
          'Pacific/Guam': 'US:Guam:Hagåtña',
          'Pacific/Saipan': 'US:Northern Mariana Islands:Saipan',
          'Pacific/Pago_Pago': 'US:American Samoa:Pago Pago',
          'America/St_Thomas': 'US:U.S. Virgin Islands:Charlotte Amalie',
          'Europe/London': 'GB:London',
          'Europe/Belfast': 'GB:Belfast',
          'America/Vancouver': 'CA:Vancouver',
          'America/Edmonton': 'CA:Edmonton',
          'America/Winnipeg': 'CA:Winnipeg',
          'America/Regina': 'CA:Regina',
          'America/Halifax': 'CA:Halifax',
          'America/St_Johns': "CA:St. John's",
          'America/Moncton': 'CA:Fredericton',
          'America/Whitehorse': 'CA:Whitehorse',
          'America/Iqaluit': 'CA:Iqaluit',
        };
        const initialCity = city || suggestions[zone];
        if (!initialCity) return;
        const saved = manualMunicipalityLocation(initialCity);
        if (saved) {
          fallback.current = saved;
          setLocation(saved);
        }
      })
      .catch(() => {});
    let wasBackground = AppState.currentState === 'background';
    const listener = AppState.addEventListener('change', (state) => {
      // iOS permission dialogs cause "inactive"; don't cancel the user's prompt.
      if (state === 'background') {
        wasBackground = true;
        cancel();
        setLocation(fallback.current);
      } else if (state === 'active' && wasBackground) {
        wasBackground = false;
        if (wantsDevice.current) void useDeviceLocation(false);
      }
    });
    const timer = setInterval(() => {
      if (
        AppState.currentState === 'active' &&
        wantsDevice.current &&
        !controller.current &&
        Date.now() - lastAttempt.current >= 5 * 60000
      ) {
        void useDeviceLocation(false);
      }
    }, 30000);
    return () => {
      mounted = false;
      locationRequest.current += 1;
      controller.current?.abort();
      listener.remove();
      clearInterval(timer);
    };
  }, []);

  return (
    <LocationContext.Provider
      value={{ location, isResolving, error, needsSettings, chooseMunicipality, useDeviceLocation }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useEchooLocation() {
  const value = useContext(LocationContext);
  if (!value) throw new Error('useEchooLocation must be used inside LocationProvider.');
  return value;
}
