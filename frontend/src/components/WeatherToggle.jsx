export default function WeatherToggle({ showWeather, onToggle }) {
  return (
    <button onClick={onToggle}
            className="flex items-center gap-1.5 text-xs font-bold tracking-widest uppercase border px-3 py-1 transition-colors"
            style={{
              backgroundColor: showWeather ? '#f97316' : 'transparent',
              color: showWeather ? 'white' : '#f97316',
              borderColor: '#f97316',
            }}>
      ⛈ WEATHER
    </button>
  )
}