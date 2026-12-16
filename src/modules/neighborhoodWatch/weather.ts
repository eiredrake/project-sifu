import { percentileValues } from './percentileTables';

export const seasons = ['Winter', 'Spring', 'Summer', 'Autumn'] as const;
export type Season = typeof seasons[number];
type Weather = { readonly label: string; readonly fahrenheit: number; readonly snowInches?: number };
export type NeighborhoodTime = {
  readonly season: Season; readonly day: number; readonly moves: number; readonly weather: Weather;
};

const movesPerDay = 4;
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
  return { season, day: 1, moves: 0, weather: weatherBySeason[season].roll(random) };
}

/** Rerolls outdoor conditions for the same season and day. */
export function changeWeather(time: NeighborhoodTime, random = Math.random): NeighborhoodTime {
  return { ...time, weather: weatherBySeason[time.season].roll(random) };
}

/** Advances one successful move and rolls weather only at the day boundary. */
export function advanceTime(time: NeighborhoodTime, random = Math.random): NeighborhoodTime {
  if (time.moves + 1 < movesPerDay) return { ...time, moves: time.moves + 1 };
  return { ...time, day: time.day + 1, moves: 0, weather: weatherBySeason[time.season].roll(random) };
}
