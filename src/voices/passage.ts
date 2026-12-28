/** Words read in one go: a sentence or a few, up to about 300 letters, which is what the voices handle well. */
export interface Piece {
  text: string;
  /** Ends a paragraph, so a longer pause follows. */
  last: boolean;
  /** How it's said, for Kokoro, in American and in British English. */
  us: string;
  gb: string;
}

// From chapter 1 of The War of the Worlds by H. G. Wells (1898, public domain).
// Kokoro reads sounds, not letters. They were worked out beforehand with
// kokoro-js 1.2.1's rules and eSpeak NG, because eSpeak NG's licence (GPL-3.0)
// would come with it if this site served it.

/** Narration, then a line of speech: about half a minute. */
export const SAMPLE: Piece[] = [
  {
    text: "He was full of speculation that night about the condition of Mars, and scoffed at the vulgar idea of its having inhabitants who were signalling us.",
    last: false,
    us: "hiː wʌz fˈʊl ʌv spˌɛkjʊlˈeɪʃən ðæt nˈaɪt ɐbˌaʊt ðə kəndˈɪʃən ʌv mˈɑːɹz, ænd skˈɔft æt ðə vˈʌlɡɚɹ aɪdˈiə ʌv ɪts hˌævɪŋ ɪnhˈæbɪtənts hˌuː wɜː sˈɪɡnəlɪŋ ˌʌs.",
    gb: "hiː wɒz fˈʊl ɒv spˌɛkjʊlˈeɪʃən ðat nˈaɪt ɐbˌaʊt ðə kəndˈɪʃən ɒv mˈɑːz, and skˈɒft at ðə vˈʌlɡəɹ aɪdˈiəɹ ɒv ɪts hˌavɪŋ ɪnhˈabɪtənts hˌuː wɜː sˈɪɡnəlɪŋ ˌʌs.",
  },
  {
    text: "His idea was that meteorites might be falling in a heavy shower upon the planet, or that a huge volcanic explosion was in progress. He pointed out to me how unlikely it was that organic evolution had taken the same direction in the two adjacent planets.",
    last: true,
    us: "hɪz aɪdˈiə wʌz ðæt mˈiːɾɪˌoːɹaɪts mˌaɪt biː fˈɔːlɪŋ ɪn ɐ hˈɛvi ʃˈaʊɚɹ əpˌɑːn ðə plˈænɪt, ɔːɹ ðˌæɾə hjˈuːdʒ vɑːlkˈænɪk ɛksplˈoʊʒən wʌz ɪn pɹˈɑːɡɹɛs. hiː pˈɔɪntᵻd ˈaʊt tə mˌiː hˌaʊ ʌnlˈaɪkli ɪt wʌz ðæt ɔːɹɡˈænɪk ˌɛvəlˈuːʃən hæd tˈeɪkən ðə sˈeɪm dᵻɹˈɛkʃən ɪnðə tˈuː ɐdʒˈeɪsənt plˈænɪts.",
    gb: "hɪz aɪdˈiə wɒz ðat mˈiːtɪˌɔːɹaɪts mˌaɪt biː fˈɔːlɪŋ ɪn ɐ hˈɛvi ʃˈaʊəɹ əpˌɒn ðə plˈanɪt, ɔː ðˌatə hjˈuːdʒ vɒlkˈanɪk ɛksplˈəʊʒən wɒz ɪn pɹˈəʊɡɹɛs. hiː pˈɔɪntɪd ˈaʊt tə mˌiː hˌaʊ ʌnlˈaɪkli ɪt wɒz ðat ɔːɡˈanɪk ɪvəlˈuːʃən had tˈeɪkən ðə sˈeɪm daɪɹˈɛkʃən ɪnðə tˈuː ɐdʒˈeɪsənt plˈanɪts.",
  },
  {
    text: "“The chances against anything manlike on Mars are a million to one,” he said.",
    last: true,
    us: "\"ðə tʃˈænsᵻz ɐɡˈɛnst ˈɛnɪθˌɪŋ mˈænlaɪk ˌɔn mˈɑːɹz ɑːɹ ɐ mˈɪliən tə wˌʌn,\" hiː sˈɛd.",
    gb: "\"ðə tʃˈansɪz ɐɡˈɛnst ˈɛnɪθˌɪŋ mˈanlaɪk ˌɒn mˈɑːz ɑːɹ ɐ mˈɪliən tə wˌɒn,\" hiː sˈɛd.",
  },
];

/** Two to three minutes, to play with the screen off. */
export const LONG: Piece[] = [
  {
    text: "In spite of all that has happened since, I still remember that vigil very distinctly: the black and silent observatory, the shadowed lantern throwing a feeble glow upon the floor in the corner, the steady ticking of the clockwork of the telescope, the little slit in the roof—an oblong profundity with the stardust streaked across it.",
    last: false,
    us: "ɪn spˈaɪt ʌv ˈɔːl ðæt hɐz hˈæpənd sˈɪns, aɪ stˈɪl ɹᵻmˈɛmbɚ ðæt vˈɪdʒɪl vˈɛɹi dɪstˈɪŋktli: ðə blˈæk ænd sˈaɪlənt əbzˈɜːvətˌoːɹi, ðə ʃˈædoʊd lˈæntɚn θɹˈoʊɪŋ ɐ fˈiːbəl ɡlˈoʊ əpˌɑːn ðə flˈoːɹ ɪnðə kˈɔːɹnɚ, ðə stˈɛdi tˈɪkɪŋ ʌvðə klˈɑːkwɜːk ʌvðə tˈɛlᵻskˌoʊp, ðə lˈɪɾəl slˈɪt ɪnðə ɹˈuːf—ɐn ˈɑːblɔŋ pɹəfˈʌndᵻɾi wɪððə stˈɑːɹdʌst stɹˈiːkt əkɹˈɑːs ɪt.",
    gb: "ɪn spˈaɪt ɒv ˈɔːl ðat hɐz hˈapənd sˈɪns, aɪ stˈɪl ɹɪmˈɛmbə ðat vˈɪdʒɪl vˈɛɹi dɪstˈɪŋktli: ðə blˈak and sˈaɪlənt ɒbzˈɜːvətəɹi, ðə ʃˈadəʊd lˈantən θɹˈəʊɪŋ ɐ fˈiːbəl ɡlˈəʊ əpˌɒn ðə flˈɔːɹ ɪnðə kˈɔːnə, ðə stˈɛdi tˈɪkɪŋ ɒvðə klˈɒkwɜːk ɒvðə tˈɛlɪskˌəʊp, ðə lˈɪtəl slˈɪt ɪnðə ɹˈuːf—ɐn ˈɒblɒŋ pɹəfˈʌndɪti wɪððə stˈɑːdʌst stɹˈiːkt əkɹˈɒs ɪt.",
  },
  {
    text: "Ogilvy moved about, invisible but audible. Looking through the telescope, one saw a circle of deep blue and the little round planet swimming in the field.",
    last: false,
    us: "ˈɑːɡɪlvi mˈuːvd ɐbˈaʊt, ɪnvˈɪzᵻbəl bˌʌt ˈɔːdᵻbəl. lˈʊkɪŋ θɹuː ðə tˈɛlᵻskˌoʊp, wˈʌn sˈɔː ɐ sˈɜːkəl ʌv dˈiːp blˈuː ænd ðə lˈɪɾəl ɹˈaʊnd plˈænɪt swˈɪmɪŋ ɪnðə fˈiːld.",
    gb: "ˈɒɡɪlvi mˈuːvd ɐbˈaʊt, ɪnvˈɪzɪbəl bˌʌt ˈɔːdɪbəl. lˈʊkɪŋ θɹuː ðə tˈɛlɪskˌəʊp, wˈɒn sˈɔː ɐ sˈɜːkəl ɒv dˈiːp blˈuː and ðə lˈɪtəl ɹˈaʊnd plˈanɪt swˈɪmɪŋ ɪnðə fˈiːld.",
  },
  {
    text: "It seemed such a little thing, so bright and small and still, faintly marked with transverse stripes, and slightly flattened from the perfect round. But so little it was, so silvery warm—a pin’s-head of light!",
    last: false,
    us: "ɪt sˈiːmd sˈʌtʃ ɐ lˈɪɾəl θˈɪŋ, sˌoʊ bɹˈaɪt ænd smˈɔːl ænd stˈɪl, fˈeɪntli mˈɑːɹkt wɪð tɹænsvˈɜːs stɹˈaɪps, ænd slˈaɪtli flˈæʔn̩d fɹʌmðə pˈɜːfɛkt ɹˈaʊnd. bˌʌt sˌoʊ lˈɪɾəl ɪt wˈʌz, sˌoʊ sˈɪlvɚɹi wˈɔːɹm—ɐ pˈɪnzhˈɛd ʌv lˈaɪt!",
    gb: "ɪt sˈiːmd sˈʌtʃ ɐ lˈɪtəl θˈɪŋ, sˌəʊ bɹˈaɪt and smˈɔːl and stˈɪl, fˈeɪntli mˈɑːkt wɪð tɹansvˈɜːs stɹˈaɪps, and slˈaɪtli flˈatənd fɹʌmðə pˈɜːfɛkt ɹˈaʊnd. bˌʌt sˌəʊ lˈɪtəl ɪt wˈɒz, sˌəʊ sˈɪlvəɹi wˈɔːm—ɐ pˈɪnzhˈɛd ɒv lˈaɪt!",
  },
  {
    text: "It was as if it quivered, but really this was the telescope vibrating with the activity of the clockwork that kept the planet in view.",
    last: true,
    us: "ɪt wʌz æz ɪf ɪt kwˈɪvɚd, bˌʌt ɹˈiəli ðɪs wʌzðə tˈɛlᵻskˌoʊp vˈaɪbɹeɪɾɪŋ wɪððɪ æktˈɪvᵻɾi ʌvðə klˈɑːkwɜːk ðæt kˈɛpt ðə plˈænɪt ɪn vjˈuː.",
    gb: "ɪt wɒz az ɪf ɪt kwˈɪvəd, bˌʌt ɹˈiəlɪ ðɪs wʌzðə tˈɛlɪskˌəʊp vaɪbɹˈeɪtɪŋ wɪððɪ aktˈɪvɪti ɒvðə klˈɒkwɜːk ðat kˈɛpt ðə plˈanɪt ɪn vjˈuː.",
  },
  {
    text: "As I watched, the planet seemed to grow larger and smaller and to advance and recede, but that was simply that my eye was tired. Forty millions of miles it was from us—more than forty millions of miles of void.",
    last: false,
    us: "æz aɪ wˈɑːtʃt, ðə plˈænɪt sˈiːmd tə ɡɹˈoʊ lˈɑːɹdʒɚ ænd smˈɔːlɚɹ ænd tʊ ɐdvˈæns ænd ɹᵻsˈiːd, bˌʌt ðæt wʌz sˈɪmpli ðæt maɪ ˈaɪ wʌz tˈaɪɚd. fˈɔːɹɾi mˈɪliənz ʌv mˈaɪlz ɪt wʌz fɹʌm ˌʌs—mˈoːɹ ðɐn fˈɔːɹɾi mˈɪliənz ʌv mˈaɪlz ʌv vˈɔɪd.",
    gb: "az aɪ wˈɒtʃt, ðə plˈanɪt sˈiːmd tə ɡɹˈəʊ lˈɑːdʒə and smˈɔːləɹ and tʊ ɐdvˈans and ɹɪsˈiːd, bˌʌt ðat wɒz sˈɪmpli ðat maɪ ˈaɪ wɒz tˈaɪəd. fˈɔːti mˈɪliənz ɒv mˈaɪlz ɪt wɒz fɹɒm ˌʌs—mˈɔː ðɐn fˈɔːti mˈɪliənz ɒv mˈaɪlz ɒv vˈɔɪd.",
  },
  {
    text: "Few people realise the immensity of vacancy in which the dust of the material universe swims.",
    last: true,
    us: "fjˈuː pˈiːpəl ɹˈiːəlaɪz ðɪ ɪmˈɛnsᵻɾi ʌv vˈeɪkənsi ɪnwˌɪtʃ ðə dˈʌst ʌvðə mətˈɪɹiəl jˈuːnɪvˌɜːs swˈɪmz.",
    gb: "fjˈuː pˈiːpəl ɹˈiəlaɪz ðɪ ɪmˈɛnsɪti ɒv vˈeɪkənsi ɪnwˌɪtʃ ðə dˈʌst ɒvðə mətˈiəɹiəl jˈuːnɪvˌɜːs swˈɪmz.",
  },
  {
    text: "Hundreds of observers saw the flame that night and the night after about midnight, and again the night after; and so for ten nights, a flame each night. Why the shots ceased after the tenth no one on earth has attempted to explain. It may be the gases of the firing caused the Martians inconvenience.",
    last: false,
    us: "hˈʌndɹɪdz ʌv əbzˈɜːvɚz sˈɔː ðə flˈeɪm ðæt nˈaɪt ænd ðə nˈaɪt ˈæftɚɹ ɐbˌaʊt mˈɪdnaɪt, ænd ɐɡˈɛn ðə nˈaɪt ˈæftɚ; ænd sˌoʊ fɔːɹ tˈɛn nˈaɪts, ɐ flˈeɪm ˈiːtʃ nˈaɪt. wˌaɪ ðə ʃˈɑːts sˈiːst ˈæftɚ ðə tˈɛnθ nˈoʊwˈʌn ˌɔn ˈɜːθ hɐz ɐtˈɛmptᵻd tʊ ɛksplˈeɪn. ɪt mˈeɪ biː ðə ɡˈæsᵻz ʌvðə fˈaɪɚɹɪŋ kˈɔːzd ðə mˈɑːɹʃənz ɪŋkənvˈiːnɪəns.",
    gb: "hˈʌndɹɪdz ɒv ɒbzˈɜːvəz sˈɔː ðə flˈeɪm ðat nˈaɪt and ðə nˈaɪt ˈaftəɹ ɐbˌaʊt mˈɪdnaɪt, and ɐɡˈɛn ðə nˈaɪt ˈaftə; and sˌəʊ fɔː tˈɛn nˈaɪts, ɐ flˈeɪm ˈiːtʃ nˈaɪt. wˌaɪ ðə ʃˈɒts sˈiːst ˈaftə ðə tˈɛnθ nˈəʊwˈɒn ˌɒn ˈɜːθ hɐz ɐtˈɛmptɪd tʊ ɛksplˈeɪn. ɪt mˈeɪ biː ðə ɡˈasɪz ɒvðə fˈaɪəɹɪŋ kˈɔːzd ðə mˈɑːʃənz ɪŋkənvˈiːnɪəns.",
  },
  {
    text: "Dense clouds of smoke or dust, visible through a powerful telescope on earth as little grey, fluctuating patches, spread through the clearness of the planet’s atmosphere and obscured its more familiar features.",
    last: true,
    us: "dˈɛns klˈaʊdz ʌv smˈoʊk ɔːɹ dˈʌst, vˈɪzᵻbəl θɹuː ɐ pˈaʊɚfəl tˈɛlᵻskˌoʊp ˌɔn ˈɜːθ æz lˈɪɾəl ɡɹˈeɪ, flˈʌktʃuːˌeɪɾɪŋ pˈætʃᵻz, spɹˈɛd θɹuː ðə klˈɪɹnəs ʌvðə plˈænɪts ˈætməsfˌɪɹ ænd əbskjˈʊɹd ɪts mˈoːɹ fəmˈɪlɪɹ fˈiːtʃɚz.",
    gb: "dˈɛns klˈaʊdz ɒv smˈəʊk ɔː dˈʌst, vˈɪzɪbəl θɹuː ɐ pˈaʊəfəl tˈɛlɪskˌəʊp ˌɒn ˈɜːθ az lˈɪtəl ɡɹˈeɪ, flˈʌktʃuːˌeɪtɪŋ pˈatʃɪz, spɹˈɛd θɹuː ðə klˈiənəs ɒvðə plˈanɪts ˈatməsfˌiə and ɒbskjˈʊəd ɪts mˈɔː fəmˈɪliə fˈiːtʃəz.",
  },
  {
    text: "One night (the first missile then could scarcely have been 10,000,000 miles away) I went for a walk with my wife. It was starlight and I explained the Signs of the Zodiac to her, and pointed out Mars, a bright dot of light creeping zenithward, towards which so many telescopes were pointed.",
    last: false,
    us: "wˈʌn nˈaɪt «ðə fˈɜːst mˈɪsəl ðˈɛn kʊd skˈɛɹsli hɐvbɪn tˈɛn mˈɪliən mˈaɪlz ɐwˈeɪ» aɪ wɛnt fɚɹə wˈɔːk wɪð maɪ wˈaɪf. ɪt wʌz stˈɑːɹlaɪt ænd aɪ ɛksplˈeɪnd ðə sˈaɪnz ʌvðə zˈoʊdiˌæk tə hɜː, ænd pˈɔɪntᵻd ˈaʊt mˈɑːɹz, ɐ bɹˈaɪt dˈɑːt ʌv lˈaɪt kɹˈiːpɪŋ zˈɛnɪθwɚd, təwˈɔːɹdz wˌɪtʃ sˌoʊ mˈɛni tˈɛlᵻskˌoʊps wɜː pˈɔɪntᵻd.",
    gb: "wˈɒn nˈaɪt «ðə fˈɜːst mˈɪsaɪl ðˈɛn kʊd skˈeəsli hɐvbɪn tˈɛn mˈɪliən mˈaɪlz ɐwˈeɪ» aɪ wɛnt fəɹə wˈɔːk wɪð maɪ wˈaɪf. ɪt wɒz stˈɑːlaɪt and aɪ ɛksplˈeɪnd ðə sˈaɪnz ɒvðə zˈəʊdiˌak tə hɜː, and pˈɔɪntɪd ˈaʊt mˈɑːz, ɐ bɹˈaɪt dˈɒt ɒv lˈaɪt kɹˈiːpɪŋ zˈɛnɪθwəd, təwˈɔːdz wˌɪtʃ sˌəʊ mˈɛni tˈɛlɪskˌəʊps wɜː pˈɔɪntɪd.",
  },
  {
    text: "It was a warm night. Coming home, a party of excursionists from Chertsey or Isleworth passed us singing and playing music. There were lights in the upper windows of the houses as the people went to bed.",
    last: false,
    us: "ɪt wʌzɐ wˈɔːɹm nˈaɪt. kˈʌmɪŋ hˈoʊm, ɐ pˈɑːɹɾi ʌv ɛkskˈɜːʃənˌɪsts fɹʌm tʃˈɜːtsi ɔːɹ ˈaɪluːˌɜːθ pˈæst ˌʌs sˈɪŋɪŋ ænd plˈeɪɪŋ mjˈuːzɪk. ðɛɹwˌɜː lˈaɪts ɪnðɪ ˌʌpɚ wˈɪndoʊz ʌvðə hˈaʊzᵻz æz ðə pˈiːpəl wɛnt tə bˈɛd.",
    gb: "ɪt wʌzɐ wˈɔːm nˈaɪt. kˈʌmɪŋ hˈəʊm, ɐ pˈɑːti ɒv ɛkskˈɜːʃənˌɪsts fɹɒm tʃˈɜːtsi ɔːɹ ˈaɪluːˌɜːθ pˈast ˌʌs sˈɪŋɪŋ and plˈeɪɪŋ mjˈuːzɪk. ðeəwˌɜː lˈaɪts ɪnðɪ ˌʌpə wˈɪndəʊz ɒvðə hˈaʊzɪz az ðə pˈiːpəl wɛnt tə bˈɛd.",
  },
  {
    text: "From the railway station in the distance came the sound of shunting trains, ringing and rumbling, softened almost into melody by the distance. My wife pointed out to me the brightness of the red, green, and yellow signal lights hanging in a framework against the sky. It seemed so safe and tranquill.",
    last: true,
    us: "fɹʌmðə ɹˈeɪlweɪ stˈeɪʃən ɪnðə dˈɪstəns kˈeɪm ðə sˈaʊnd ʌv ʃˈʌntɪŋ tɹˈeɪnz, ɹˈɪŋɪŋ ænd ɹˈʌmblɪŋ, sˈɔfənd ˈɔːlmoʊst ˌɪntʊ mˈɛlədi baɪ ðə dˈɪstəns. maɪ wˈaɪf pˈɔɪntᵻd ˈaʊt tə mˌiː ðə bɹˈaɪtnəs ʌvðə ɹˈɛd, ɡɹˈiːn, ænd jˈɛloʊ sˈɪɡnəl lˈaɪts hˈæŋɪŋ ɪn ɐ fɹˈeɪmwɜːk ɐɡˈɛnst ðə skˈaɪ. ɪt sˈiːmd sˌoʊ sˈeɪf ænd tɹˈæŋkwɪl.",
    gb: "fɹʌmðə ɹˈeɪlweɪ stˈeɪʃən ɪnðə dˈɪstəns kˈeɪm ðə sˈaʊnd ɒv ʃˈʌntɪŋ tɹˈeɪnz, ɹˈɪŋɪŋ and ɹˈʌmblɪŋ, sˈɒfənd ˈɔːlməʊst ˌɪntʊ mˈɛlədi baɪ ðə dˈɪstəns. maɪ wˈaɪf pˈɔɪntɪd ˈaʊt tə mˌiː ðə bɹˈaɪtnəs ɒvðə ɹˈɛd, ɡɹˈiːn, and jˈɛləʊ sˈɪɡnəl lˈaɪts hˈaŋɪŋ ɪn ɐ fɹˈeɪmwɜːk ɐɡˈɛnst ðə skˈaɪ. ɪt sˈiːmd sˌəʊ sˈeɪf and tɹˈaŋkwɪl.",
  },
];
