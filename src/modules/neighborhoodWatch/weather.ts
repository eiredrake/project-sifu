export const seasons = ['Winter', 'Spring', 'Summer', 'Autumn'] as const;
export type Season = typeof seasons[number];
type Weather = { readonly label: string; readonly fahrenheit: number; readonly snowInches?: number };
export type NeighborhoodTime = {
  readonly season: Season; readonly day: number; readonly moves: number; readonly weather: Weather;
};

const movesPerDay = 4;
const weatherBySeason: Record<Season, readonly Weather[]> = {
  Winter: [{ label: 'Clear and icy', fahrenheit: 18, snowInches: 8 },
    { label: 'Snowing', fahrenheit: 25, snowInches: 12 }, { label: 'Overcast', fahrenheit: 37 }],
  Spring: [{ label: 'Rain', fahrenheit: 49 }, { label: 'Clear', fahrenheit: 62 }],
  Summer: [{ label: 'Clear', fahrenheit: 82 }, { label: 'Thunderstorms', fahrenheit: 74 }],
  Autumn: [{ label: 'Windy', fahrenheit: 53 }, { label: 'Fog', fahrenheit: 44 }],
};

/** Chooses an entry uniformly using the supplied random source. */
function choose<T>(entries: readonly T[], random: () => number): T {
  return entries[Math.floor(random() * entries.length)];
}

/** Rolls the opening season and first day's weather. */
export function startTime(random = Math.random): NeighborhoodTime {
  const season = choose(seasons, random);
  return { season, day: 1, moves: 0, weather: choose(weatherBySeason[season], random) };
}

/** Rerolls outdoor conditions for the same season and day. */
export function changeWeather(time: NeighborhoodTime, random = Math.random): NeighborhoodTime {
  return { ...time, weather: choose(weatherBySeason[time.season], random) };
}

/** Advances one successful move and rolls weather only at the day boundary. */
export function advanceTime(time: NeighborhoodTime, random = Math.random): NeighborhoodTime {
  if (time.moves + 1 < movesPerDay) return { ...time, moves: time.moves + 1 };
  return { ...time, day: time.day + 1, moves: 0, weather: choose(weatherBySeason[time.season], random) };
}
