// Words too common to say two notes are about the same thing (D-6). English only, like the OCR.
export const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    'a about above after again against all also am an and any are aren as at be because been before being below between ' +
    'both but by can could did do does doing don down during each few for from further had has have having he her here ' +
    'hers him his how i if in into is isn it its just me more most my no nor not now of off on once only or other our ' +
    'out over own same she should so some such than that the their them then there these they this those through to too ' +
    'under until up us very was we were what when where which while who whom why will with would you your yours'
  ).split(' '),
)
