// Each chapter starts on a tab with a control that exists without network data.
// These indices are persisted per member, so keep their order stable.
export const chapters = [
  {
    title: 'Home',
    tab: '/',
    steps: [
      ['city', 'Welcome to Echoo', 'Tap your city to see where you can explore.'],
      [
        'city-close',
        'Explore anywhere',
        'Search the UK or Canada by city or postcode. Tap × to keep your current city.',
        'city-sheet',
      ],
      ['surprise', 'Let Echoo choose', 'Tap Surprise me for a local pick based on your tastes.'],
      [
        'place-close',
        'A place at a glance',
        'Like, save or share up top. Go there opens directions. Tap × to return.',
        'place/[id]',
      ],
    ],
  },
  {
    title: 'Plan',
    tab: '/',
    steps: [
      ['planner', 'Build a Flow', 'Tap Plan an outing to put stops together.'],
      ['plan-food', 'Pick your first stop', 'Search for a place or tap Food to see places to eat.', 'planner'],
      [
        'plan-close',
        'Make it yours',
        'Use + to add stops, set a budget and map your Flow. Tap × to leave it for later.',
        'planner',
      ],
      ['calendar', 'See your week', 'Tap Calendar to bring plans and passes together.'],
      [
        'calendar-city',
        'Your plans in one place',
        'Use + to add something. Tap City events to see what’s on.',
        'calendar',
      ],
      ['calendar-close', 'Find a day out', 'Browse events by date and city. Tap × to return Home.', 'calendar'],
    ],
  },
  {
    title: 'Tickets & cinema',
    tab: '/',
    steps: [
      ['tickets', 'Find a show', 'Tap Tickets to browse events near you.'],
      ['passes', 'From shows to seats', 'On Sale Now lists available tickets. Tap My Passes.', 'tickets'],
      ['tickets-back', 'Ready at the door', 'Confirmed passes live here. Tap the back arrow.', 'tickets'],
      ['cinema', 'Movie night', 'Tap Cinema to explore films and trailers.'],
      [
        'cinema-back',
        'Watch before you choose',
        'Tap a film to watch its trailer anytime. Tap the back arrow now.',
        'cinema',
      ],
    ],
  },
  {
    title: 'Discover',
    tab: '/',
    steps: [
      ['discover', 'Find your next favourite', 'Tap Discover for local ideas, events and activities.'],
      [
        'culture',
        'See a different side',
        'Search in your own words or tap Culture Lens to explore by culture.',
      ],
      [
        'culture-close',
        'Explore by culture',
        'Pick a culture to narrow suggestions. Tap × to keep your current view.',
        'culture-sheet',
      ],
      ['mood', 'What fits today?', 'Use Tonight or Weekend for events. Tap Choose a mood for more ideas.'],
      ['mood-pick', 'Follow a feeling', 'Tap Romantic to look for date spots nearby.'],
      [
        'clear-search',
        'Try another search',
        'Search for food, music or free things to do. Tap × to clear this search.',
      ],
      [
        'category',
        'Browse by interest',
        'All Places shows everything. Tap the highlighted category to narrow it down.',
      ],
      ['activity', 'Go one level deeper', 'Search inside a category or tap the highlighted activity.'],
      ['free', 'Set your budget', 'Choose a price range or tap Free to see options with no admission charge.'],
      ['any', 'See all prices', 'Some places have no price listed. Tap Any to include them again.'],
      [
        'activity-back',
        'Explore the results',
        'Use + Flow to plan a visit or Go there for directions. Tap the arrow to go back.',
      ],
      ['categories-back', 'Back to the daily picks', 'Tap All categories to see the full selection again.'],
    ],
  },
  {
    title: 'Maps',
    tab: '/discover',
    steps: [
      ['maps', 'See what’s close', 'Tap Maps to explore places around you.'],
      ['map-food', 'Explore the area', 'Search the map or tap Food to find places to eat.'],
      ['filters', 'Narrow the list', 'Tap the sliders to filter the results in this area.'],
      [
        'filters-close',
        'Find a good fit',
        'Filter by distance, price, hours or rating. Tap Show to return.',
        'filters-sheet',
      ],
      [
        'map-all',
        'See the whole area',
        'Tap a pin for details or use the list. Tap All to bring every category back.',
      ],
    ],
  },
  {
    title: 'Link Up',
    tab: '/maps',
    steps: [
      ['link-up', 'Connect in person', 'Tap Link Up to see venue introductions and mutual chats.'],
      [
        'privacy',
        'Stay in control',
        'You choose when to check in. Tap the shield for privacy and safety tips.',
      ],
    ],
  },
  {
    title: 'Profile',
    tab: '/link-up',
    steps: [
      ['profile', 'Your space', 'Tap Profile to find your places, plans and settings.'],
      [
        'library',
        'Keep your favourites',
        'Edit profile updates your tastes. Tap Saved & liked places to see your collection.',
      ],
      [
        'liked',
        'Save it for later',
        'Bookmarks keep places in Saved. Tap Liked to see places you’ve given a heart.',
        'library',
      ],
      [
        'library-close',
        'Your shortlist',
        'Open a place to see it again. Tap × to return to Profile.',
        'library',
      ],
      ['memory', 'Plans worth keeping', 'Tap Planning memory & saved routes to manage what Echoo remembers.'],
      [
        'memory-back',
        'You choose what stays',
        'Review saved routes and your planning preferences here. Tap the back arrow.',
        'planning-memory',
      ],
      ['outings', 'Make visits count', 'Verified visits earn city points and badges. Tap Outings & recaps.'],
      [
        'outings-close',
        'Pick up where you left off',
        'Follow your stops or look back at past outings. Tap × to return.',
        'outing',
      ],
    ],
  },
  {
    title: 'Settings',
    tab: '/profile',
    steps: [
      [
        'notifications',
        'Choose your alerts',
        'Tap Notifications to see reminders, invitations and Link Up alerts.',
      ],
      [
        'notifications-back',
        'Only what you want',
        'Each alert has its own switch. Tap the back arrow to leave them as they are.',
        'notifications',
      ],
      ['account', 'Manage your account', 'You can change the theme here. Tap Subscription, account & help.'],
      [
        'account-back',
        'Help is here',
        'Manage purchases, find support or review privacy information. Tap Back.',
        'account',
      ],
      ['home', 'You’re ready', 'Replay this walkthrough from Profile anytime. Tap Home to finish.'],
    ],
  },
] as const;

export type Step = (typeof chapters)[number]['steps'][number];
export type Target = Step[0];
export type Rect = { x: number; y: number; width: number; height: number };
export const tourSteps = chapters.flatMap((chapter, index) =>
  (chapter.steps as readonly Step[]).map(([target, title, body, screen = '(tabs)']) => ({
    target,
    title,
    body,
    screen,
    chapter: index,
    section: chapter.title,
  })),
);

export function tourFor(hasCulture: boolean) {
  return hasCulture
    ? tourSteps.filter(({ target }) => !['mood', 'mood-pick', 'clear-search'].includes(target))
    : tourSteps;
}

// Leave a 44 pt tap area even on small icons. Keep the explanation on the
// larger side of the cutout and let its contents scroll at large text sizes.
export function placement(rect: Rect, width: number, height: number, top: number, bottom: number) {
  const w = Math.min(width - 8, Math.max(44, rect.width + 8));
  const h = Math.min(height - 8, Math.max(44, rect.height + 8));
  const x = Math.max(4, Math.min(width - w - 4, rect.x + (rect.width - w) / 2));
  const y = Math.max(4, Math.min(height - h - 4, rect.y + (rect.height - h) / 2));
  const above = y - top,
    below = height - bottom - y - h;
  const gap = 16;
  return {
    hole: { left: x, top: y, width: w, height: h, borderRadius: Math.min(20, h / 2) },
    card: {
      ...(above > below ? { bottom: height - y + gap } : { top: y + h + gap }),
      maxHeight: Math.max(64, Math.max(above, below) - gap - 8),
    },
  };
}
