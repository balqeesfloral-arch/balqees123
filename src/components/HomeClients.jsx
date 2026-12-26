import './HomeClients.css';

const portraits = [
  {
    image: 'anjum', width: 758, height: 1000,
    name: ['فندق أنجم مكة', 'Anjum Hotel Makkah'],
    location: ['جبل الكعبة', 'Jabal Al Kaaba'],
    alt: ['واجهة فندق أنجم مكة', 'The façade of Anjum Hotel Makkah'],
    source: 'Anjum_Hotel_Makkah_2.jpg', author: 'King Eliot',
  },
  {
    image: 'abraj-al-bait', width: 750, height: 1000,
    name: ['موفنبيك برج هاجر', 'Mövenpick Hajar Tower'],
    location: ['أبراج البيت', 'Abraj Al Bait'],
    alt: ['أبراج البيت بجوار المسجد الحرام، حيث يقع فندق موفنبيك', 'The Abraj Al Bait complex, home to Mövenpick, beside the Grand Mosque'],
    source: 'Makkah_clock_tower.jpg', author: 'Yasmin alaaeldeen',
  },
  {
    image: 'al-naseem', width: 840, height: 630,
    name: ['ميلينيوم مكة النسيم', 'Millennium Makkah Al Naseem'],
    location: ['النسيم', 'Al Naseem'],
    alt: ['فندق ميلينيوم خلف جامع عائشة الراجحي في حي النسيم', 'Millennium Hotel behind Aisha Al Rajhi Mosque in Al Naseem'],
    source: 'Alrajhi_Mosque_in_Mecca.jpg', author: 'عمرو',
  },
];

const clients = [
  ['بارك إن باي راديسون النسيم', 'Park Inn by Radisson Al Naseem'],
  ['بارك إن باي راديسون العزيزية', 'Park Inn by Radisson Aziziyah'],
  ['بارك إن باي راديسون ذاخر الشرقي', 'Park Inn by Radisson Thakher Alsharqi'],
  ['بارك إن باي راديسون ذاخر الغربي', 'Park Inn by Radisson Thakher Algharbi'],
  ['راديسون مكة مدينة ذاخر', 'Radisson Hotel Makkah Thakher City'],
  ['أبراج لو مريديان مكة – كدي', 'Le Méridien Towers Makkah, Kudai'],
  ['لو مريديان مكة – أجياد', 'Le Méridien Makkah, Ajyad'],
  ['فور بوينتس باي شيراتون النسيم', 'Four Points by Sheraton Al Naseem'],
  ['ورقان العزيزية', 'Wirgan Al Azizyah'],
  ['ورقان النور', 'Wirgan Al Noor'],
  ['فندق إنفينيتي مكة', 'Infinity Hotel Makkah'],
  ['فندق سجى مكة', 'Saja Makkah Hotel'],
  ['فندق تايم', 'TIME Hotel'],
  ['فنادق مكارم', 'Makarem Hotels'],
  ['فندق الماسة جراند', 'Al Massa Grand Hotel'],
  ['كلينيك النسيم', 'Al Naseem Clinic'],
];

export default function HomeClients({ lang }) {
  const ar = lang === 'ar';
  const i = ar ? 0 : 1;
  return (
    <section className="home-clients shell" aria-labelledby="home-clients-title">
      <header>
        <span className="eyebrow">{ar ? 'في مكة، نقول «أهلًا» بالورد' : 'A FLORAL WELCOME IN MAKKAH'}</span>
        <h2 id="home-clients-title">{ar ? 'أبرز عملائنا' : 'Our clients'}</h2>
        <p>{ar
          ? 'بلقيس الورد مؤسسة رائدة في تنسيق الزهور وتجميل المساحات الخضراء في مكة المكرمة. من باقة الاستقبال إلى حديقة الفندق، نصمّم لكل مكان ما يعبّر عن هويته، ونعتني به موسمًا بعد موسم.'
          : 'Balqees Floral is a leading floral design and landscaping firm in Makkah. From a bouquet at reception to a hotel garden, we design for the character of each place and care for it season after season.'}</p>
      </header>
      <div className="home-clients-gallery">
        {portraits.map(hotel => (
          <figure key={hotel.image}>
            <img src={`/assets/clients/${hotel.image}.webp`} alt={hotel.alt[i]}
              loading="lazy" decoding="async" width={hotel.width} height={hotel.height}/>
            <figcaption><small>{hotel.location[i]}</small>{hotel.name[i]}</figcaption>
          </figure>
        ))}
      </div>
      <ul aria-label={ar ? 'ومن عملائنا أيضًا' : 'More of our clients'}>
        {clients.map(name => <li key={name[1]}>{name[i]}</li>)}
      </ul>
      <div className="home-clients-note">
        <span>{ar ? 'وعملاء آخرون نعتزّ بخدمتهم' : 'And many more we are proud to serve'}</span>
        <details>
          <summary>{ar ? 'مصادر الصور' : 'Photo credits'}</summary>
          <p>{portraits.map(hotel => (
            <a key={hotel.image} href={`https://commons.wikimedia.org/wiki/File:${hotel.source}`} target="_blank" rel="noreferrer">
              {hotel.location[i]} · <bdi>{hotel.author}</bdi>
            </a>
          ))}</p>
          {ar ? 'الصور مصغّرة ومحوّلة إلى WebP وتُعرض بقصّ متجاوب وفق ترخيص ' : 'Resized WebP images with responsive cropping, licensed under '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
        </details>
      </div>
    </section>
  );
}
