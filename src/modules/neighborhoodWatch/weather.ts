import { percentileValues } from './percentileTables';

export const seasons = ['Winter', 'Spring', 'Summer', 'Autumn'] as const;
export type Season = typeof seasons[number];
type Weather = { readonly label: string; readonly fahrenheit: number; readonly snowInches?: number };
export type NeighborhoodTime = {
  readonly season: Season; readonly day: number; readonly moves: number; readonly minuteOfDay?: number; readonly weather: Weather;
};

export const minutesPerTick = 30;
const noon = 12 * 60;
const minutesPerDay = 24 * 60;
const seasonTable = percentileValues('starting-season', seasons.map((season) => [25, season, season]));
const weatherBySeason = {
  Winter: percentileValues<Weather>('winter-weather', [
    [34, 'icy', { label: 'Clear and icy', fahrenheit: 18, snowInches: 8 }],
    [33, 'snow', { label: 'Snowing', fahrenheit: 25, snowInches: 12 }],
    [33, 'overcast', { label: 'Overcast', fahrenheit: 37 }],
  ]),
  Spring: percentileValues<Weather>('spring-weather', [
    [50, 'rain', { label: 'Rain', fahrenheit: 49 }], [50, 'clear', { label: 'Clear', fahrenheit: 62 }],
  ]),
  Summer: percentileValues<Weather>('summer-weather', [
    [50, 'clear', { label: 'Clear', fahrenheit: 82 }], [50, 'storms', { label: 'Thunderstorms', fahrenheit: 74 }],
  ]),
  Autumn: percentileValues<Weather>('autumn-weather', [
    [50, 'wind', { label: 'Windy', fahrenheit: 53 }], [50, 'fog', { label: 'Fog', fahrenheit: 44 }],
  ]),
};
export const weatherTables = [seasonTable, ...Object.values(weatherBySeason)].map(({ table }) => table);

/** Rolls the opening season and first day's weather. */
export function startTime(random = Math.random): NeighborhoodTime {
  const season = seasonTable.roll(random);
  return { season, day: 1, moves: 0, minuteOfDay: noon, weather: weatherBySeason[season].roll(random) };
}

/** Rerolls outdoor conditions for the same season and day. */
export function changeWeather(time: NeighborhoodTime, random = Math.random): NeighborhoodTime {
  return { ...time, weather: weatherBySeason[time.season].roll(random) };
}

/** Reads older saves on the same saved day, using their elapsed moves since noon. */
function minuteOfDay(time?: NeighborhoodTime): number {
  return time?.minuteOfDay ?? noon + (time?.moves ?? 0) * minutesPerTick;
}

export function clockText(time?: NeighborhoodTime): string {
  const minute = minuteOfDay(time);
  const hour = Math.floor(minute / 60);
  return 'Day ' + (time?.day ?? 1) + ' · ' + (hour % 12 || 12) + ':' +
    String(minute % 60).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
}

/** Advances one 30-minute tick and changes daily weather at midnight. */
export function advanceTime(time: NeighborhoodTime, random = Math.random): NeighborhoodTime {
  const next = minuteOfDay(time) + minutesPerTick;
  if (next < minutesPerDay) return { ...time, moves: time.moves + 1, minuteOfDay: next };
  return { ...time, day: time.day + 1, moves: 0, minuteOfDay: next % minutesPerDay,
    weather: weatherBySeason[time.season].roll(random) };
}
