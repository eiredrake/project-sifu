/** User-facing unit preferences supplied by the host application. */
export type ModulePreferences = {
  readonly measurements: 'us' | 'metric';
  readonly temperature: 'fahrenheit' | 'celsius';
};
