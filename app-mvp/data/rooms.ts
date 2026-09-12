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
 *
 * MEASURE AT THE WALL PLANE, NOT AT THE NEAREST EDGE OF THE FURNITURE. The
 * bedroom and the hotel room were both measured against the foot of the bed,
 * which is the part closest to the camera and therefore the widest part of it
 * in the picture. The bed is 60 inches either way, so the number looked
 * reasonable, and it made every piece hang about 1.8 times too large.
 *
 * The check that catches it: measure something small that is definitely flat
 * against the wall or right beside it, a bedside table, a socket, a door, and
 * see whether its width in inches comes out believable. The hotel bedside
 * tables come out at 27 inches under the corrected scale and came out at 15
 * under the old one.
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
      hang: { x: 0.494, y: 0.145 },
      tilt: 0,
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
      widthPerInch: 0.323 / 60,
      reference: 'headboard',
      floorY: 0.787,
      hang: { x: 0.497, y: 0.16 },
      tilt: 0,
      light: 'right',
      wallTone: '#e8e1cf',
      uncertain: false,
      note: 'Measured across the headboard, taken as 60 inches wide.',
    },
  },
  {
    id: 'hallway',
    name: 'Hallway',
    blurb: 'A long wall. Where a gallery set earns its keep.',
    photo: '/rooms/hallway.jpg',
    placement: {
      wall: [{ x: 0.606, y: 0.01 }, { x: 0.948, y: 0.01 }, { x: 0.948, y: 0.7 }, { x: 0.565, y: 0.7 }],
      /**
       * The one turned wall, so this is the one scale that is NOT what a ruler
       * held against the photograph would read.
       *
       * The console table is 40 inches along the wall and covers 0.145 of the
       * image, but only because the wall is seen at an angle. Undoing the
       * angle gives the scale the wall would have square on, which is what the
       * renderers expect, and they put the angle back.
       */
      widthPerInch: 0.145 / 40 / Math.cos((55 * Math.PI) / 180),
      reference: 'console table',
      floorY: 0.76,
      hang: { x: 0.672, y: 0.31 },
      tilt: -55,
      light: 'front',
      wallTone: '#e8e1cf',
      uncertain: false,
      note: 'Measured across the console table, taken as 40 inches wide. The far door is the wrong reference here: it is at the end of the hall, several metres behind the wall a piece would hang on.',
    },
  },
  {
    id: 'hotel-room',
    name: 'Hotel room',
    blurb: 'The repeat order. One specification across a whole floor.',
    photo: '/rooms/hotel-room.jpg',
    placement: {
      wall: [{ x: 0.12, y: 0 }, { x: 0.87, y: 0 }, { x: 0.87, y: 0.235 }, { x: 0.12, y: 0.235 }],
      widthPerInch: 0.3525 / 76,
      reference: 'headboard',
      floorY: 0.807,
      hang: { x: 0.496, y: 0.135 },
      tilt: 0,
      light: 'right',
      wallTone: '#dedbd1',
      uncertain: false,
      note: 'Measured across the headboard, taken as 76 inches wide.',
    },
  },
  {
    id: 'office',
    name: 'Office',
    blurb: 'Behind a desk, where the words and scripture pieces sell.',
    photo: '/rooms/office.jpg',
    placement: {
      wall: [{ x: 0.19, y: 0.02 }, { x: 0.99, y: 0.02 }, { x: 0.99, y: 0.79 }, { x: 0.65, y: 0.79 }],
      widthPerInch: 0.458 / 48,
      reference: 'desk',
      floorY: 0.84,
      hang: { x: 0.62, y: 0.175 },
      // Very slightly turned: the camera sits left of centre, so the right of
      // this wall is a touch further away. Small enough to argue about, big
      // enough that a dead flat rectangle looks stuck on.
      tilt: 4,
      light: 'left',
      wallTone: '#d9d7ce',
      uncertain: false,
      note: 'Measured against the desk, taken as 48 inches wide.',
    },
  },
];

export const roomById = (id: string) => rooms.find((room) => room.id === id);
