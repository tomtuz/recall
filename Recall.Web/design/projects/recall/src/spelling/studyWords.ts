// Study words the dictionaries lack, from the course cards. Each group takes the endings of a
// word the dictionary knows, so "interpoliavimo" and "interpoliavimui" are known as well.
export type SpellLang = "en" | "lt";

const list = (text: string) => text.trim().split(/\s+/);

// "interpol" gives interpoliuoti, interpoliuoja, interpoliavo and all that grows from them
const VERBS = list(`interpoli aproksim minimiz maksimiz diverg konverg ekstrapoli keš autentifik
  maršrutiz diskretiz valid optimiz diferencij dekompili normaliz denormaliz integral obfusk
  podėli autoriz iter`);

export const STUDY_WORDS: Record<SpellLang, [string, string[]][]> = {
  en: [
    [
      "friend",
      list(`backend frontend endpoint middleware microservice wireframe breakpoint composable
        getter setter resolver eigenvalue eigenvector hostname username localhost webhook tokenizer
        keyset verifier balancer matcher dataset subclass superclass namespace codebase repo config
        param enum struct mutex runtime timestamp whitespace lookup lifecycle serverless cacheable
        nullable scalable async auth idempotence idempotency statelessness sharding preflight
        backpropagation discretization denormalization orthogonality modifiability scalability
        invertible invertibility rebase prefetch refactor autocomplete unhandled destructuring
        decompiled spline softmax sigmoid overfitting underfitting hyperparameter covariance`),
    ],
    [
      "friend",
      list(`Kubernetes Docker Vue Vuex Pinia React Vite Jira Dependabot Gmail Matplotlib Euler
        Gauss Jacobi Lagrange Hermite Chebyshev Simpson Runge Kutta Seidel Cholesky Householder
        Frobenius Haar Akima Richardson Romberg Legendre`),
    ],
  ],
  lt: [
    ["organizuoti", VERBS.map((verb) => `${verb}uoti`)],
    ["organizuoja", VERBS.map((verb) => `${verb}uoja`)],
    ["organizavo", VERBS.map((verb) => `${verb}avo`)],
    [
      "organizacija",
      list(`ekstrapoliacija eliminacija konvergencija divergencija autentifikacija autorizacija
        validacija virtualizacija aproksimacija interpoliacija iteracija rekursija replikacija
        hipermedija medija regresija normalizacija optimizacija serializacija diskretizacija`),
    ],
    [
      "planas",
      list(`splainas determinantas mikroservisas serveris gradientas skaliaras centroidas
        intervalas subintervalas optimizatorius`),
    ],
    ["technika", list("harmonika")],
    [
      "apskaitinis",
      list(`iteracinis gradientinis matricinis parametrinis rekurentinis baricentrinis
        idempotentinis singuliarinis banginis skaitinis tiesinis netiesinis neuroninis
        diagonalinis kaskadinis`),
    ],
    [
      "normalus",
      list("ortogonalus singuliarus nesinguliarus antisimetriškas nekomutatyvus imperatyvus"),
    ],
    [
      "",
      list(`Gauso Jakobio Lagranžo Lagranžas Ermito Čiobyševo Čebyševo Teiloro Eulerio Euleris
        Simpsono Simpsonui Hemingo Furje Ležandro Legero Ričardsono Broideno Koteso Haro Rafsono
        Rombergo Choleckio Frobenijaus Zeidelio Rungės Kutos Niutono Niutonas Kramerio Rolio
        netiktis netikties netikčių netiktys netiktį sigmoidė sigmoidės determinanto determinantai
        geometriškai matriciškai skaitiškai algebriškai parametriškai singuliariai tiesiškai
        pusiaukirta pusiaukirtos pusiaukirtą pusiaukirtų pusiaukirtai pusiaukirtis
        artinys artinio artiniui artinį artinyje artiniu artiniai artinių artiniams
        pirmyneigė pirmyneigės pirmyneigę sąlygotumas sąlygotumo sąlygotumą diagonalė diagonalės
        diagonalę diagonalėje normalė normalės normalę požingsnis požingsniai požingsnių
        ortogonalumas ortogonalumo ortogonalumą Hankelio Hausholderio rekurencinė rekurencinę kvazi json npm`),
    ],
  ],
};
