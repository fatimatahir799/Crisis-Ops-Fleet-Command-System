export default function WeatherToggle({ showWeather, onToggle }) {
  return (
    <button
      onClick={onToggle}
      className="flex items-center gap-1.5 text-xs font-bold tracking-widest uppercase px-3 py-1.5 border transition-colors"
      style={{
        backgroundColor: showWeather ? '#f97316' : 'transparent',
        color: showWeather ? '#0a0f1e' : '#f97316',
        borderColor: '#f97316',
      }}
    >
      ☁ WEATHER {showWeather ? 'ON' : 'OFF'}
    </button>
  )
}