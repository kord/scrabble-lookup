import React from 'react';
import { render, screen } from '@testing-library/react';

// Provide lightweight fake dictionaries so this smoke test doesn't build the
// multi-megabyte real dictionaries when the module graph is imported.
jest.mock('./dict/scrabbledicts', () => {
  const makeFake = () => ({
    check: () => false,
    findValidPrefixes: () => [] as string[],
    findValidSuffixes: () => [] as string[],
    findAnagrams: () => ({
      matches: [],
      isPartial: false,
      maxLength: 0,
      totalTiles: 0,
      totalFound: 0,
      truncated: false,
    }),
    getWordCount: () => 0,
  });
  const info = (id: string, name: string, description: string) => ({
    id,
    name,
    description,
    instance: makeFake(),
  });
  return {
    SowpodsDictionary: makeFake(),
    Csw22Dictionary: makeFake(),
    Twl06Dictionary: makeFake(),
    Wow24Dictionary: makeFake(),
    AVAILABLE_DICTIONARIES: [
      info('sowpods', 'SOWPODS', 'Int\'l tournament standard'),
      info('twl06', 'TWL06', 'North American tournament list'),
      info('csw22', 'CSW22', '2022 Collins Scrabble Words'),
      info('wow24', 'WOW24', 'Words of Wonder 2024'),
    ],
  };
});

import App from './App';

test('renders the Scrabble Helper heading', () => {
  render(<App />);
  expect(
    screen.getByRole('heading', { name: /scrabble helper/i })
  ).toBeInTheDocument();
});

