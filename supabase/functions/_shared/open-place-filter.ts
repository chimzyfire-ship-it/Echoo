// The regional index stores venue kinds and activity tags, not provider queries.
// Match broad category requests without widening a specific typed search.
export function openPlaceFilter(intent: string, query: string, activity?: string) {
  if (activity) return { p_tag: activity === 'all-places' ? null : activity, p_text: null };
  const kinds: Record<string, string> = {
    food: 'restaurant', cafes: 'cafe', nightlife: 'nightclub', music: 'music venue',
    art: 'gallery', markets: 'marketplace', tourism: 'museum',
  };
  if (Object.hasOwn(kinds, intent)) return { p_tag: null, p_text: kinds[intent] };
  if (intent !== 'discover' && intent !== 'search') return null;
  const text = query.trim().toLowerCase();
  if (!text || text === 'things to do') return { p_tag: null, p_text: null };
  const aliases: [RegExp, string][] = [
    [/^(?:caf[eé]s?|coffee|(?:specialty )?coffee shops?)$/, 'cafe'],
    [/^(?:restaurants?|dining|food)$/, 'restaurant'],
    [/^(?:parks?(?: and botanical gardens)?)$/, 'park'],
    [/^baker(?:y|ies)$/, 'bakery'],
    [/^museums?$/, 'museum'],
    [/^art galler(?:y|ies)$/, 'gallery'],
    [/^nightclubs?$/, 'nightclub'],
    [/^bars?$/, 'bar'],
    [/^pubs?$/, 'pub'],
  ];
  return { p_tag: null, p_text: aliases.find(([pattern]) => pattern.test(text))?.[1] ?? text };
}
