import { CATEGORIES } from '@dropvault/shared';
import type { OfferFiltersInput } from '../api/client';
import { categoryLabel } from '../format';
import { useGames } from '../hooks/useOffers';

interface Props {
  value: OfferFiltersInput;
  onChange: (value: OfferFiltersInput) => void;
}

/** The filter bar. It only collects choices; the server does the filtering. */
export function OfferFilters({ value, onChange }: Props) {
  const games = useGames();
  const set = <K extends keyof OfferFiltersInput>(key: K, next: OfferFiltersInput[K]) => onChange({ ...value, [key]: next });

  return (
    <form className="filters" onSubmit={(event) => event.preventDefault()} aria-label="Filters">
      <label>
        Search
        <input type="search" value={value.search} onChange={(e) => set('search', e.target.value)} placeholder="Offer name" />
      </label>
      <label>
        Game
        <select value={value.gameId} onChange={(e) => set('gameId', e.target.value)}>
          <option value="">All games</option>
          {games.data?.games.map((game) => (
            <option key={game.id} value={game.id}>
              {game.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Category
        <select value={value.category} onChange={(e) => set('category', e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {categoryLabel(category)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Opens from
        <input type="date" value={value.openFrom} onChange={(e) => set('openFrom', e.target.value)} />
      </label>
      <label>
        Opens until
        <input type="date" value={value.openTo} onChange={(e) => set('openTo', e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={value.liveOnly} onChange={(e) => set('liveOnly', e.target.checked)} />
        Live only
      </label>
    </form>
  );
}
