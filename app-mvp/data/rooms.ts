/**
 * The sample rooms, measured once and written down.
 *
 * Every placement below was produced by the same prompt /api/stage runs live,
 * then committed. That is the point: a customer who taps "living room" gets an
 * instant, free answer, because the measuring was paid for once, here, rather
 * than on every visit.
 *
 * The photographs are generated, not real Lagos homes, and the interface says
 * so. They exist for the customer who wants to see the piece at a believable
 * size before deciding whether to go and photograph their own wall.
 *
 * REGENERATING: the scripts that made and measured these are described in
 * README.md under "The sample rooms". Both are offline, one-time steps.
 */

import type { Room } from '@/lib/stage';

export const rooms: Room[] = [
  {
    id: 'living-room',
    name: 'Living room',
    blurb: 'Above a three seat sofa. The most common wall by far.',
    photo: '/rooms/living-room.jpg',
    placement: {
      wall: [{ x: 0.105, y: 0 }, { x: 0.779, y: 0 }, { x: 0.779, y: 0.862 }, { x: 0.125, y: 0.862 }],
      widthPerInch: 0.509 / 84,
      reference: 'three seat sofa',
      floorY: 0.862,
      light: 'left',
      wallTone: '#e7e4d6',
      uncertain: false,
      note: 'Measured against the sofa, taken as 84 inches wide.',
    },
  },
  {
    id: 'bedroom',
    name: 'Bedroom',
    blurb: 'Over the headboard, where a pair or a small set works.',
    photo: '/rooms/bedroom.jpg',
    placement: {
      wall: [{ x: 0.181, y: 0.025 }, { x: 0.735, y: 0.025 }, { x: 0.735, y: 0.525 }, { x: 0.335, y: 0.525 }],
      widthPerInch: 0.58 / 60,
      reference: 'double bed',
      floorY: 0.79,
      light: 'right',
      wallTone: '#e8e1cf',
      uncertain: false,
      note: 'Measured against the bed, taken as 60 inches wide.',
    },
  },
  {
    id: 'hallway',
    name: 'Hallway',
    blurb: 'A long wall. Where a gallery set earns its keep.',
    photo: '/rooms/hallway.jpg',
    placement: {
      wall: [{ x: 0.606, y: 0.01 }, { x: 0.948, y: 0.01 }, { x: 0.948, y: 0.7 }, { x: 0.565, y: 0.7 }],
      widthPerInch: 0.114 / 32,
      reference: 'doorway',
      floorY: 0.76,
      light: 'front',
      wallTone: '#e8e1cf',
      uncertain: false,
      note: 'Measured against the door, taken as 32 inches wide.',
    },
  },
  {
    id: 'hotel-room',
    name: 'Hotel room',
    blurb: 'The repeat order. One specification across a whole floor.',
    photo: '/rooms/hotel-room.jpg',
    placement: {
      wall: [{ x: 0.12, y: 0 }, { x: 0.87, y: 0 }, { x: 0.87, y: 0.235 }, { x: 0.12, y: 0.235 }],
      widthPerInch: 0.65 / 76,
      reference: 'king bed',
      floorY: 0.86,
      light: 'right',
      wallTone: '#dedbd1',
      uncertain: false,
      note: 'Measured against the bed, taken as 76 inches wide.',
    },
  },
  {
    id: 'office',
    name: 'Office',
    blurb: 'Behind a desk, where the words and scripture pieces sell.',
    photo: '/rooms/office.jpg',
    placement: {
      wall: [{ x: 0.19, y: 0.02 }, { x: 0.99, y: 0.02 }, { x: 0.99, y: 0.79 }, { x: 0.65, y: 0.79 }],
      widthPerInch: 0.58 / 48,
      reference: 'desk',
      floorY: 0.81,
      light: 'left',
      wallTone: '#d9d7ce',
      uncertain: false,
      note: 'Measured against the desk, taken as 48 inches wide.',
    },
  },
];

export const roomById = (id: string) => rooms.find((room) => room.id === id);
