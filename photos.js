// Every photo, in groups. The gallery fills one screen with each group; two or three photos to a group works best.
// To add one, put the picture in the photos folder, with a copy 1200 px wide in photos/small for phones, and add a line like the others.
// tone is the colour behind the group: wall, oxide, tile, night, lamp, green or cream.
// at says which part to keep when a photo is cropped to fit: across, then down.
export default [
  { title: 'The house', tone: 'wall', photos: [
    { file: 'above-day.webp', w: 1800, h: 1494, text: 'The bungalow from above', at: '30% 60%' },
    { file: 'front.webp', w: 1600, h: 1066, text: 'The front steps' },
    { file: 'yard.webp', w: 1600, h: 1066, text: 'The yard', at: '20% 50%' },
  ] },
  { title: 'Veranda and garden', tone: 'oxide', photos: [
    { file: 'swing.webp', w: 1600, h: 1066, text: 'The veranda swing', at: '40% 75%' },
    { file: 'side.webp', w: 1600, h: 1066, text: 'Along the veranda', at: '30% 85%' },
    { file: 'palms.webp', w: 1800, h: 957, text: 'The house through the palms', at: '50% 60%' },
  ] },
  { title: 'Living and dining', tone: 'tile', photos: [
    { file: 'living-room.webp', w: 1600, h: 970, text: 'Cane sofas in the living room' },
    { file: 'living.webp', w: 1600, h: 674, text: 'The living room' },
    { file: 'dining.webp', w: 1600, h: 1066, text: 'The dining table', at: '55% 100%' },
  ] },
  { title: 'After dark', tone: 'night', photos: [
    { file: 'night.webp', w: 1600, h: 1066, text: 'The front steps at night' },
    { file: 'fire.webp', w: 1600, h: 1066, text: 'Chairs around a fire in the yard', at: '50% 75%' },
  ] },
  { title: 'Bedrooms', tone: 'lamp', photos: [
    { file: 'four-poster.webp', w: 1600, h: 1066, text: 'A bedroom with a four-poster bed', at: '52% 60%' },
    { file: 'television.webp', w: 1600, h: 1066, text: 'A four-poster bed facing the television', at: '60% 60%' },
    { file: 'dressing-table.webp', w: 1600, h: 1066, text: 'A bedroom with a dressing table', at: '80% 60%' },
  ] },
];
