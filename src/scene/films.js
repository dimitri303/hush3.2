export const studio = 'Vesper Pictures';
export const films = [
  'The Last Summer in Kyoto', 'Velvet Lies', 'Midnight Passenger',
  'A Beautiful Alibi', 'Neon Witness', 'The Silent City'
].map((title,tile)=>({ title,tile,year:1981+tile }));
export const programme = [
  [4,'Harper Vale','VESPER PICTURES PRESENTS'],
  [4,films[4].title,'A FILM BY KAZUO MORI'],
  [6,'Tokyo premiere','NEON WITNESS  /  DEC 1985'],
  [4,films[4].title,'NOW SHOWING'],
  [8,'Harper Vale','IN CONVERSATION'],
  [0,films[0].title,'1981  /  THE EARLY YEARS'],
  [1,films[1].title,'1982  /  PSYCHOLOGICAL DRAMA'],
  [2,films[2].title,'1983  /  NOIR'],
  [3,films[3].title,'1984  /  CRIME'],
  [7,'On set','BEHIND NEON WITNESS'],
  [5,films[5].title,'COMING IN 1986']
];
