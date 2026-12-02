// A small, local search vocabulary, not a general-purpose translation service.
// Only the user's query is transformed; blog content is never sent to a model.
const vocabulary: Record<string, string> = {
  'south korea': '한국', 'jeju island': '제주도', 'things to do': '가볼만한 곳',
  'places to visit': '가볼만한 곳', 'day trip': '당일치기', 'hidden gems': '숨은 명소',
  'street food': '길거리 음식', 'travel guide': '여행 가이드',
  mokpo: '목포', seoul: '서울', busan: '부산', pusan: '부산', incheon: '인천',
  daegu: '대구', daejeon: '대전', gwangju: '광주', ulsan: '울산', sejong: '세종',
  jeju: '제주', seogwipo: '서귀포', jeonju: '전주', gyeongju: '경주', gangneung: '강릉',
  sokcho: '속초', yeosu: '여수', suncheon: '순천', andong: '안동', suwon: '수원',
  chuncheon: '춘천', gapyeong: '가평', paju: '파주', pohang: '포항', tongyeong: '통영',
  geoje: '거제', namhae: '남해', gunsan: '군산', damyang: '담양', boseong: '보성',
  jecheon: '제천', wonju: '원주', cheongju: '청주', cheonan: '천안', gongju: '공주',
  buyeo: '부여', gangjin: '강진', haenam: '해남', wando: '완도', korea: '한국',
  trips: '여행', trip: '여행', travel: '여행', itinerary: '여행 코스', sightseeing: '관광',
  attractions: '관광지', restaurants: '맛집', restaurant: '맛집', food: '음식',
  cafes: '카페', cafe: '카페', coffee: '커피', bakeries: '빵집', bakery: '빵집',
  beaches: '해변', beach: '해변', parks: '공원', park: '공원',
  museums: '박물관', museum: '박물관', markets: '시장', market: '시장',
  temples: '사찰', temple: '사찰', hiking: '등산', shopping: '쇼핑',
  nightlife: '밤문화', hotels: '호텔', hotel: '호텔', accommodation: '숙소',
  spring: '봄', summer: '여름', autumn: '가을', winter: '겨울',
  family: '가족', kids: '아이', romantic: '데이트', budget: '가성비',
};
const phrases = Object.keys(vocabulary).sort((a, b) => b.length - a.length);
const matcher = new RegExp(`\\b(?:${phrases.join('|')})\\b`, 'gi');
export function koreanBlogQuery(query: string): string {
  return query.trim().replace(matcher, match => vocabulary[match.toLowerCase()]).replace(/\s+/g, ' ');
}
