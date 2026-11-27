// Prices in this merchandising fixture are in rupees; Product stores paisa.
const pieces = [
  {
    name: 'Sage Embroidered Kurta',
    category: 'Women',
    collection: 'Everyday Edit',
    fabric: 'Cotton lawn',
    color: 'Sage',
    image: 'sage',
    price: 4250,
    stock: [6, 12, 9, 4],
    description:
      'Ivory embroidery frames the neckline of this sage lawn kurta. The straight cut works with plain trousers for an everyday two-piece look.',
  },
  {
    name: 'Ivory Classic Kurta',
    category: 'Men',
    collection: 'Everyday Edit',
    fabric: 'Cotton',
    color: 'Ivory',
    image: 'ivory',
    price: 3850,
    stock: [4, 11, 8, 6],
    description:
      'A band collar and narrow button placket give this ivory kurta a clean front. Wear the shirt with a white shalwar or contrasting trousers.',
  },
  {
    name: 'Meher Three-Piece Suit',
    category: 'Festive',
    collection: 'Festive Edit',
    fabric: 'Cambric',
    color: 'Terracotta',
    image: 'rust',
    price: 7950,
    original: 8950,
    stock: [3, 6, 5, 2],
    description:
      'A terracotta shirt with pale floral embroidery, coordinating trousers and a matching dupatta. The border brings the three pieces together.',
    care: 'Hand wash separately in cold water. Press embroidery from the reverse.',
  },
  {
    name: 'Indigo Printed Lawn',
    category: 'Unstitched',
    collection: 'Heritage Edit',
    fabric: 'Lawn',
    color: 'Indigo',
    image: 'indigo',
    price: 3450,
    stock: [16],
    description:
      'Cream botanical motifs stand out against an indigo ground. Unstitched lawn fabric for a shirt cut to your preferred length and fit.',
  },
  {
    name: 'Gulab Pintuck Kurta',
    category: 'Women',
    collection: 'Winter Edit',
    fabric: 'Khaddar',
    color: 'Dusty rose',
    image: 'gulab',
    price: 4650,
    stock: [5, 10, 7, 3],
    description:
      'Fine pintucks lead down the front of this dusty rose khaddar kurta. Ivory cuff embroidery adds detail to the straight sleeves.',
  },
  {
    name: 'Midnight Band-Collar Kurta',
    category: 'Men',
    collection: 'Everyday Edit',
    fabric: 'Cotton',
    color: 'Midnight navy',
    image: 'midnight',
    price: 4150,
    stock: [3, 9, 12, 5],
    description:
      'A deep navy cotton kurta with a stand collar and concealed placket. The straight hem and side openings sit neatly over an ivory shalwar.',
  },
  {
    name: 'Genda Embroidered Three-Piece',
    category: 'Festive',
    collection: 'Festive Edit',
    fabric: 'Cambric',
    color: 'Marigold',
    image: 'genda',
    price: 8450,
    stock: [2, 7, 4, 1],
    description:
      'An ochre shirt and trousers paired with a sheer dupatta. Tonal embroidery at the neckline and a fine gold border finish this festive set.',
    care: 'Hand wash the shirt and trousers separately. Handle the dupatta gently and use a cool iron.',
  },
  {
    name: 'Neel Botanical Print Set',
    category: 'Unstitched',
    collection: 'Heritage Edit',
    fabric: 'Printed cotton',
    color: 'Dusty teal',
    image: 'neel',
    price: 3250,
    original: 3650,
    stock: [18],
    description:
      'Cream sprigs run across a dusty teal shirt print. A coordinating patterned panel and plain trouser fabric leave the cut and finishing up to you.',
  },
]

export const sampleCategories = ['Women', 'Men', 'Unstitched', 'Festive'].map(
  (name) => ({
    name,
    image: '/media/' + pieces.find((p) => p.category === name).image + '.webp',
  }),
)

export const sampleProducts = pieces.map((p) => {
  const sizes =
    p.category === 'Unstitched' ? ['Unstitched'] : ['S', 'M', 'L', 'XL']
  return {
    name: p.name,
    slug: p.name.toLowerCase().replaceAll(' ', '-'),
    category: p.category,
    collection: p.collection,
    fabric: p.fabric,
    brand: 'SITARAZ',
    price: p.price * 100,
    original: (p.original || 0) * 100,
    description: p.description,
    care: p.care || 'Wash with similar colours in cool water. Dry in shade.',
    stitching: p.category === 'Unstitched' ? 'Unstitched' : 'Ready to wear',
    images: ['/media/' + p.image + '.webp'],
    demo: true,
    catalogSample: true,
    published: true,
    featured: true,
    variants: sizes.map((size, i) => ({
      sku: p.image.toUpperCase() + '-' + size,
      size,
      color: p.color,
      physical: p.stock[i],
      reserved: 0,
      damaged: 0,
    })),
  }
})
