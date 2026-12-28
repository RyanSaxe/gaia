// Every block that can stand in a painted world, and the palettes a region can
// have. A new block is added to this list and nowhere else.

import type { Block, Catalog, PaletteChoice } from "./blocks.ts";

const BLOCKS: readonly Block[] = [
  {
    id: "home",
    says: "A lived-in village cottage or house where everyday domain logic, feature modules, models, components, handlers, or substantive helpers reside, with a garden around it for its smaller parts. Choose home for normal substantive code modules that form the village's living neighborhood.",
    stands: ["plot"],
    rank: [0.5, 1],
    often: 0.13,
    speaks: {
      acts: 2.4,
      needed: 1.5,
      long: 0.8,
      weight: 4,
      keeps: -3,
      tells: -3,
    },
    copies: 0,
    garden: [1, 2, 4, 6, 8],
    body: {
      stature: "walls",
      foot: [3.2, 6, 8.6, 11, 13.5],
      reach: [4.5, 8, 11, 14, 17],
      maxSlope: 0.34,
      grounding: "pad",
    },
    choices: {
      tradition: {
        ask: "Who built it, and out of what?",
        options: {
          thatch:
            "Limewashed walls under a deep soft thatch, low and kindly, round at every edge, for code that feels gentle: it deals in words, text and pages.",
          halftimber:
            "Dark oak frame and pale plaster under steep warm tiles, for code that feels like a craftsman's: it fits many small parts together exactly.",
          shingle:
            "Boards, shingles, rough posts and wide porches: a woodland house, for code that feels handmade and easygoing, an extra somebody added for joy.",
          slate:
            "Gray stone, slate and square chimneys, plain and built for weather, for code that feels guarded and strict: it holds something safe for others and lets nobody change it by accident.",
          turf: "Logs and field stone under a living meadow roof: shy, ancient, half hill, for code from another time that few look after any more.",
          villa:
            "Ochre plaster, arched windows and wide hipped eaves: sunlit and sociable, for code that receives guests: it serves, shows and answers.",
        },
      },
      growth: {
        ask: "How did it grow?",
        options: {
          gathered:
            "Round one hearth: gables crowd together and share their warmth, for code whose parts all serve one thing.",
          strung:
            "In a line, each part lower than the last, for code that does one job after another.",
          elbow:
            "Round a yard, with arms that shelter what happens between them, for code that brings other code together.",
          climbed:
            "Upward: tall, narrow and curious, with rooms hung on its sides, for code that kept growing as more was asked of it.",
        },
      },
      climber: {
        ask: "What climbs it?",
        options: {
          ivy: "Ivy, old and thick, that has made the house its own, for code that much other code hangs on.",
          roses:
            "Climbing roses, trained and forgiven, for code that people care for and like to show.",
          wisteria:
            "Wisteria along the eaves, hanging in long violet flowers, for playful code that makes something beautiful.",
          vine: "A creeper in a few long stems, green on most walls and russet on some, for code that reaches for much other code.",
          swept:
            "Almost nothing. Someone likes clean walls, for exact code with nothing left over.",
        },
      },
    },
  },
  {
    id: "landmark",
    says: "What a whole region is known by: one great work of many hands, that everybody steers by.",
    stands: ["heart"],
    rank: [0, 1],
    often: 32,
    speaks: {},
    copies: 0,
    body: {
      stature: "walls",
      foot: [4.5, 6.8, 10, 13.5, 17.5],
      reach: [6, 9, 13, 16, 20],
      maxSlope: 0.34,
      grounding: "pad",
    },
    choices: {
      form: {
        ask: "What did people raise here?",
        options: {
          tower:
            "A lone stone watchtower or spire, patient and upright, for a focused utility, CLI command, validator, observer, or watcher that keeps lookout.",
          mill: "A great windmill with long turning sails, always at work, for a pipeline, transformer, builder, renderer, compiler, or planner that turns one thing into another.",
          keep: "A great round stone keep, ring upon ring, shut tight, for a foundational core engine, schema, runtime, store, or central library that everything depends on.",
          arcade:
            "Tall colonnaded arches striding over the land, one beside the other, for a collection of sibling modules, components, commands, primitives, or parallel features.",
          hall: "A round domed civic hall, for a top-level app shell, hub, or orchestrator where many subsystems gather under one roof.",
          bridge:
            "A high stone bridge with houses crowded on it, for an adapter, RPC/IPC boundary, protocol layer, or connector joining two distinct halves.",
          tree: "An ancient hollowed oak grown into a living hall, for a deep rooted legacy core, self-contained archive, or organic world, flora, or content subsystem.",
        },
        often: { bridge: -9 },
        near: { water: { bridge: 9 } },
      },
      stone: {
        ask: "What stone is it?",
        options: {
          honey:
            "Warm golden stone that holds the evening, for code that makes something beautiful.",
          silver: "Cool gray stone, sober and old, for code from another time.",
          chalk: "Pale limestone, cut clean, for exact code with clear edges.",
          rose: "Red-brown stone and brick, close and friendly, for code that people start and handle themselves.",
        },
      },
      roof: {
        ask: "What covers it?",
        options: {
          slate:
            "Blue slate, exact and weatherproof, for the core that must let nothing through.",
          tile: "Clay tile, warm and mended often, for busy code in which the daily work is done.",
          thatch:
            "Thatch or shingle, soft and homely, for easygoing extras or old code.",
        },
      },
      build: {
        ask: "How does it carry itself?",
        options: {
          slender:
            "It reaches up, light on its feet, for code that is small for what it does.",
          stout: "It sits deep and broad, for code that carries much.",
        },
      },
    },
  },
  {
    id: "working",
    says: "A specialized trade or infrastructure building (mill, glasshouse, beacon, observatory, smithy, granary, belfry, or hall of records). Reserve working for dedicated infrastructure: engines, compilers, build pipelines, storage stores, indexers, schedulers, servers, or analyzers—not ordinary domain or feature modules.",
    stands: ["plot", "heart"],
    rank: [0.45, 1],
    often: 0.055,
    speaks: {
      acts: 2.0,
      needed: 1.6,
      weight: 3.2,
      long: 0.9,
      keeps: 0.2,
    },
    copies: 0,
    garden: [1, 2, 3, 4, 5],
    body: {
      stature: "walls",
      foot: [5.2, 6.4, 7.8, 9.2, 10.6],
      reach: [6.4, 7.8, 9.4, 11.2, 13.0],
      maxSlope: 0.34,
      grounding: "pad",
    },
    choices: {
      kind: {
        ask: "What work is carried on here?",
        options: {
          watermill:
            "A stone and timber watermill with a turning wheel beside the race, for code that streams, pipelines or turns a steady flow of work.",
          greenhouse:
            "An arched iron-and-glass conservatory filled with warm foliage, for code that nurtures, renders, grows or shows living things.",
          lighthouse:
            "A tall whitewashed coastal tower with a warm lantern gallery, for code that guides, serves, signals or faces the outside world.",
          observatory:
            "A stone drum under a copper dome and brass telescope slit, for code that measures, inspects, analyzes or traces what happens.",
          workshop:
            "A timber-and-stone smithy with a hearth chimney, porch and anvil yard, for code that compiles, builds, packs or crafts outputs.",
          granary:
            "A stout stone-and-timber storehouse raised on staddle stones, for code that caches, stores, persists or holds structured records.",
          windmill:
            "A tapering stone-and-timber smock mill with broad lattice sails, for code that transforms, converts or drives heavy work.",
          "bell-tower":
            "A tall stone belfry with an open lantern stage and hanging bell, for code that schedules, broadcasts, notifies or coordinates timing.",
          archive:
            "A colonnaded stone hall with tall leaded windows and bookshelves within, for code that catalogs, documents, defines schemas or keeps reference records.",
        },
        near: { water: { watermill: 1.6, lighthouse: 1.4 } },
      },
    },
  },
  {
    id: "civic",
    says: "A shared civic structure where paths meet, people gather or cross: a stall, pavilion, fountain, bridge, abbey, sundial or stone arch. For code that connects parts, mediates exchanges, shares state or anchors older foundations.",
    stands: ["plot", "heart"],
    rank: [0.3, 0.95],
    often: 0.07,
    speaks: {
      tells: 1.2,
      needed: 1.4,
      shapes: 0.8,
      weight: 1.8,
    },
    copies: 0,
    body: {
      stature: "walls",
      foot: [3.0, 3.6, 4.4, 5.4, 6.4],
      reach: [3.8, 4.6, 5.6, 6.8, 8.0],
      maxSlope: 0.34,
      grounding: "pad",
    },
    choices: {
      kind: {
        ask: "What public place stands here?",
        options: {
          "market-stall":
            "A striped canvas awning over timber counters piled with wares, for code that exchanges messages, serves requests or trades values.",
          gazebo:
            "An octagonal timber pavilion with lattice rails and a warm lantern, for code where several parts meet and coordinate.",
          fountain:
            "A tiered stone basin with bright water and mossy curbs, for code that supplies shared values, tokens or state to everything around it.",
          "covered-bridge":
            "A roofed timber bridge resting on mossy stone abutments, for code that bridges two sides, adapts protocols or translates formats.",
          abbey:
            "Weathered Gothic stone arches and tracery softened by ivy, for older foundational code whose structure still anchors the land.",
          sundial:
            "A carved stone plinth with a brass gnomon marking the sun, for code that tracks time, clocks, schedules or steady cadence.",
          "aqueduct-arch":
            "Tall dressed stone arches carrying a channel overhead, for code that routes data, pipes streams or carries traffic across boundaries.",
        },
        near: {
          water: { "covered-bridge": 1.6, "aqueduct-arch": 1.2 },
          path: { "market-stall": 0.9, gazebo: 0.7, fountain: 0.7 },
        },
      },
    },
  },
  {
    id: "waterfront",
    says: "A waterside timber or stone work built for boats, channels and currents: a pier, boathouse, weir, moored sloop or channel pilings. For code that handles streams, sockets, ports, channels or external I/O.",
    stands: ["plot", "company"],
    requires: ["water"],
    rank: [0.1, 0.85],
    often: 0.07,
    speaks: {
      acts: 0.9,
      needs: 1.1,
      needed: 0.7,
      weight: 0.2,
    },
    copies: 3,
    body: {
      stature: "hard",
      foot: [2.2, 2.8, 3.5, 4.2, 4.9],
      reach: [3.0, 3.8, 4.6, 5.4, 6.2],
      maxSlope: 0.32,
      grounding: "upright",
    },
    choices: {
      kind: {
        ask: "What stands by the water?",
        options: {
          dock: "A weathered oak pier with coiled mooring ropes and a painted rowboat beside it, for code that sends or receives calls at a boundary.",
          boathouse:
            "A gabled timber shed perched on pilings over a boat slipway, for code that manages connections, sessions or worker lifecycles.",
          weir: "A mossy stone dam with a timber sluice gate and iron lifting wheel, for code that throttles, filters, buffers or gates a flow.",
          sailboat:
            "A painted wooden sloop with furled canvas sails moored to a stake, for code that fetches, travels across networks or carries payloads.",
          pilings:
            "A lashed cluster of oak channel pilings topped with a harbor beacon, for code that marks ports, endpoints or channel boundaries.",
        },
        near: {
          water: {
            dock: 1.8,
            boathouse: 1.8,
            weir: 1.8,
            sailboat: 1.8,
            pilings: 1.8,
          },
        },
      },
    },
  },
  {
    id: "wayfinding",
    says: "A wayside fixture that guides travelers, posts notices or marks a threshold: a lantern, noticeboard, milestone, lychgate or stone bench alcove. For code that routes, exports entry points, documents usage or welcomes callers.",
    stands: ["plot", "company", "garden"],
    requires: ["path"],
    rank: [0, 0.65],
    often: 0.18,
    speaks: {
      tells: 1.6,
      needs: 1.0,
      shapes: 0.8,
      weight: -0.6,
    },
    most: 1,
    copies: 4,
    body: {
      stature: "hard",
      foot: [1.3, 1.6, 2.0, 2.3, 2.7],
      reach: [1.7, 2.1, 2.5, 2.9, 3.4],
      maxSlope: 0.26,
      grounding: "terrace",
    },
    choices: {
      kind: {
        ask: "What marks the way here?",
        options: {
          "street-lantern":
            "A wrought-iron wayside lamp on a timber post casting a warm pool on the lane, for code that highlights, logs or illuminates behavior.",
          noticeboard:
            "A shingled timber board pinned with crisp notices and maps, for code that lists commands, guides, help text or public exports.",
          milestone:
            "A weathered carved stone post set beside the track, for code that marks versions, constants, checkpoints or fixed offsets.",
          lychgate:
            "A roofed timber gateway framing the entrance to a yard or lane, for code that guards an entry point, router or public boundary.",
          "bench-alcove":
            "A curved dry-stone nook with a worn timber seat facing the path, for code that gives callers a quiet helper or convenient default.",
        },
        near: {
          path: {
            "street-lantern": 0.9,
            noticeboard: 0.8,
            milestone: 1.0,
            lychgate: 0.8,
            "bench-alcove": 0.7,
          },
        },
      },
    },
  },
  {
    id: "yardcraft",
    says: "A piece of homestead craft kept beside a house or lane: a vine pergola, dovecote, brick oven, haystack or orchard trellis. For helper code that bakes fixtures, tends caches, dispatches small notes or keeps tidy rows.",
    stands: ["garden", "company"],
    requires: ["garden"],
    rank: [0, 0.7],
    often: 0.24,
    speaks: {
      keeps: 1.4,
      acts: 0.8,
      checks: 0.6,
    },
    most: 1,
    copies: 6,
    body: {
      stature: "hard",
      foot: [1.5, 1.8, 2.1, 2.4, 2.8],
      reach: [1.9, 2.3, 2.7, 3.1, 3.6],
      maxSlope: 0.26,
      grounding: "terrace",
    },
    choices: {
      kind: {
        ask: "What household craft stands here?",
        options: {
          pergola:
            "A weathered timber arbor draped with climbing vines and clusters of bloom, for code that wraps, decorates or shelters a helper flow.",
          dovecote:
            "A tall stone-and-timber pigeon tower with rows of nesting holes, for code that dispatches events, queues small messages or tracks listeners.",
          "brick-oven":
            "A domed clay-and-brick bakehouse beside oak barrels and firewood, for code that bakes assets, warms caches or prepares artifacts.",
          haystack:
            "A golden thatched stack of dry hay beside a wooden handcart, for code that bundles fixtures, buffers batches or holds reserve data.",
          "trellis-row":
            "Staked wooden trellises trained with neat fruiting vines, for code that keeps ordered rows, tables or structured lists.",
        },
      },
    },
  },
  {
    id: "wilding",
    says: "A lively natural stand or outcrop beyond the garden fence: bamboo, a mossy fallen log, sunflowers and scarecrow, cypress windbreak, mushroom ring or chalk ledge. For small utility code, test fixtures, guards and odd helpers.",
    stands: ["plot", "company"],
    rank: [0, 0.7],
    often: 0.11,
    speaks: {
      checks: 0.6,
      shapes: 0.8,
      keeps: 0.7,
      weight: -0.4,
    },
    copies: 6,
    body: {
      stature: "full",
      foot: [1.3, 1.6, 2.0, 2.5, 3.0],
      reach: [1.6, 2.1, 2.7, 3.4, 4.1],
      maxSlope: 0.26,
      grounding: "terrace",
    },
    choices: {
      kind: {
        ask: "What natural feature grows or juts here?",
        options: {
          "bamboo-grove":
            "Slender green canes whispering together in a tight clump, for lean, fast utility code that bends without breaking.",
          "hollow-log":
            "A mossy fallen trunk carpeted with ferns and shelf fungi, for legacy helpers or quiet fallback code tucked into the wood.",
          "sunflower-scarecrow":
            "Bright tall sunflowers crowding around a straw-hatted garden scarecrow, for watchful validation, lint or test-guard code.",
          "cypress-row":
            "A slim upright row of dark Mediterranean cypresses breaking the wind, for boundary checks, guards or narrow pipeline stages.",
          "mushroom-ring":
            "A fairy ring of pale and russet toadstools in mossy turf, for small clustered helpers, hooks or fixtures that spring up together.",
          "chalk-outcrop":
            "Stratified pale limestone ledges breaking through the hillside turf, for crisp constants, small schemas or bare bedrock primitives.",
        },
        near: {
          wood: { "hollow-log": 1.0, "mushroom-ring": 1.2 },
          garden: { "sunflower-scarecrow": 1.0 },
          water: { "bamboo-grove": 0.9 },
          path: { "cypress-row": 0.8 },
        },
      },
    },
  },
  {
    id: "tree",
    says: "A tree of a wood. It is alive and at work all day: it takes something in and gives something back. Great and small of one family stand close together, and a sapling is as much a tree as an old oak, for code that does one job of its own.",
    stands: ["plot", "company"],
    rank: [0, 1],
    often: 1,
    speaks: {
      acts: 1.5,
      weight: 2.4,
      keeps: -1.6,
      tells: 0.2,
      shapes: -0.4,
      checks: -0.6,
    },
    copies: 4,
    body: {
      stature: "crown",
      foot: [0.4, 0.5, 0.7, 1, 1.5],
      reach: [1.9, 2.8, 4.3, 6.2, 8.8],
    },
    choices: {
      species: {
        ask: "What kind of tree is it?",
        options: {
          oak: "Broad, stubborn and generous, outlasting everyone, for code that feels strong and that others lean on.",
          lime: "Soft, sunny and generous, humming with bees over a quiet lane, for code that feels helpful and is glad to be asked.",
          beech:
            "Calm and gray, its leaves laid in level tiers, for code that feels orderly: it sorts, ranks, counts or arranges.",
          maple:
            "Quick and warm, the first to change its color, for code that turns one thing into another.",
          blossom:
            "Brief and tender. Rare, and everyone stops to look, for code that makes something to be looked at.",
          birch:
            "Bright and light: slim white trunks under thin quick leaves, for small code that does one easy thing.",
          fir: "Upright and dark: a spire of drooping boughs, patient, for code that goes step by step, the same way every time.",
          cedar:
            "Ancient and grave: it holds out level shelves of deep green, with air between them, for code that keeps and remembers.",
          pine: "Tough and solitary: a bent red trunk with flat clouds of needles, for code that must withstand bad input, files and failure.",
          poplar:
            "Narrow and restless: a tall flame of leaves that marks a boundary, a mill or a road, for code that reads what comes in or sends something out.",
          willow:
            "Soft and sheltering: long withes that hang to the ground, happiest near water, for code that wraps round something else.",
          thorn:
            "Small and unbowed: a hill tree combed flat by one wind, gripping the turf, for code that is stubborn about one rule.",
          elder:
            "The oldest of all: a hollow oak, more trunk than tree, still in leaf, for code from another time that nobody dares to fell.",
        },
        often: { blossom: -0.42, willow: -0.35 },
        near: {
          garden: {
            blossom: 0.27,
            oak: 0.2,
            beech: 0.2,
            maple: 0.2,
            thorn: -0.4,
            fir: -0.4,
            elder: -0.4,
          },
          orchard: { blossom: 0.42 },
          water: { willow: 0.95, poplar: 0.2, birch: 0.2 },
          wood: { oak: 0.2, beech: 0.2 },
          pines: { fir: 0.6, pine: 0.6 },
        },
      },
      stance: {
        ask: "How did it grow?",
        options: {
          spreading:
            "Alone in the open, with room to stretch, for code that others come to.",
          reaching:
            "Among others, always climbing to the light, for code that needs much other code.",
          leaning:
            "Against years of wind from one side, for code that was bent to fit something awkward.",
          parted:
            "In several stems from one root, for code that can go more than one way.",
        },
      },
      foot: {
        ask: "What keeps it company?",
        options: {
          clear:
            "Nothing but grass and its own roots, for code that needs nothing else.",
          ivy: "Ivy that climbs a little higher every year, for code that much has come to hang on.",
          flowers:
            "Small flowers that like its shade, for code that is a pleasure to use.",
          moss: "Moss and ferns in the damp between its roots, for quiet code that is seldom touched.",
        },
      },
    },
  },
  {
    id: "shrub",
    says: "A bush, as in a hedge. It stands guard round something else, and catches what would slip through before it does harm, for code that feels watchful: it asks whether something is so, tests, escapes, trims or cleans up.",
    stands: ["plot", "company"],
    rank: [0, 0.6],
    often: 0.5,
    speaks: { checks: 1.2, shapes: 0.6, acts: 0.3, weight: 0.8, keeps: -0.8 },
    copies: 4,
    body: {
      stature: "full",
      foot: [0.6, 0.8, 1.1, 1.5, 2],
      reach: [0.8, 1.1, 1.5, 2.1, 2.7],
    },
    choices: {
      form: {
        ask: "What grows here?",
        options: {
          cottage:
            "A rounded garden bush covered in small flowers. Cheerful, busy, beside every cottage path.",
          hydrangea:
            "Great round heads over wide leaves, by a kitchen wall. Settled, generous, full of color.",
          rose: "An old rose, arching and thorned. Beloved, a little difficult, worth the care.",
          lilac:
            "Many slim stems and a sweet scented crown, higher than you expect. Quiet, graceful, remembered.",
          berry:
            "Upright and dark as holly, bright with berries. Sturdy, watchful, a thing by a closed door.",
          broom:
            "A fountain of fine whips strung with small blooms. Light, dry, of windswept ground.",
          fern: "Arching fronds in damp shade: lush, ancient, half hidden.",
          bramble:
            "A rolling thicket of thorny canes, bloom and fruit together. Rough, generous, hard to pass.",
          juniper:
            "Blue-green plumes leaning from the wind over a twisted stem. Patient, resinous, very old.",
          topiary:
            "Box cushions, and a spire, an arch or a bird clipped out of them. Formal, exact, somebody's long idea by a gate.",
        },
        often: { topiary: -0.45, hydrangea: -0.45 },
        near: {
          garden: {
            cottage: 0.55,
            hydrangea: 1,
            rose: 0.55,
            lilac: 0.55,
            topiary: 1,
            bramble: -0.5,
            broom: -0.5,
            juniper: -0.5,
          },
          water: { fern: 0.5 },
          wood: { fern: 0.5, bramble: 0.2, berry: 0.2 },
        },
      },
      bloom: {
        ask: "What is the temper of its flowers?",
        options: {
          warm: "Rosy, coral and amber: glad, dear and sunny.",
          cool: "Blue and violet: calm, clear as water.",
          pale: "White and cream: clean, hushed, half lost in haze.",
        },
      },
    },
  },
  {
    id: "flowers",
    says: "Flowers. They do no work and carry nothing. Many small bright things stand together to be read at a glance: names, titles, labels, dates and lists, for whatever tells people something.",
    stands: ["plot", "company"],
    rank: [0, 0.6],
    often: 0.55,
    speaks: { keeps: 1.5, tells: 2.4, weight: -2.2, acts: -0.3 },
    copies: 4,
    body: {
      stature: "low",
      foot: [0.6, 0.8, 1.05, 1.4, 1.8],
      reach: [0.75, 1, 1.3, 1.75, 2.2],
    },
    choices: {
      planting: {
        ask: "Which flowers would people think of here?",
        options: {
          border:
            "A cottage border, tall behind and low in front, tended for years, for a long text with many different things in it.",
          foxgloves:
            "Spires at the wood's edge, in the shade of old walls: a little secret, a little dangerous, for what only the initiated should touch.",
          spires:
            "Lupins and larkspur, strong and upright, every one worked the same way, for entries that follow one pattern.",
          lilies:
            "Great dusky trumpets over long dark leaves, for a title or a name that wants to be seen.",
          irises:
            "Swords and silk among the reeds, still and precise, for an exact value, a version or a number.",
          poppies:
            "Bold and brief, sown by the wind over broken, dry ground, for news and changes that are soon out of date.",
          lavender:
            "Neat, calm and useful, humming with bees, for a list one comes back to, such as commands or parts.",
          daisies:
            "Small, plain and sunny, happy anywhere, for a short plain word.",
          bluebells:
            "Quiet and many, all bowing the same way in deep shade, for what stands in the background and is seldom read.",
          meadow:
            "A tangle of hay and wild color that nobody planted, for free text that wanders from one thing to the next.",
        },
        often: {
          border: -0.3,
          lavender: -0.3,
          lilies: -0.3,
          irises: -0.5,
          meadow: 0.3,
          daisies: 0.3,
          poppies: 0.3,
        },
        near: {
          garden: {
            border: 0.8,
            lavender: 0.8,
            lilies: 0.8,
            spires: 0.5,
            meadow: -0.3,
            daisies: -0.3,
            poppies: -0.3,
          },
          water: { irises: 1.3 },
          wood: {
            foxgloves: 0.5,
            bluebells: 0.5,
            meadow: -0.3,
            daisies: -0.3,
            poppies: -0.3,
          },
        },
      },
      mood: {
        ask: "What is its temper?",
        options: {
          warm: "Rosy, coral and amber: glad and sunny.",
          cool: "Blue and violet: calm and clear as water.",
          pale: "White and cream: clean, hushed, half lost in haze.",
        },
      },
    },
  },
  {
    id: "rock",
    says: "A stone in the grass. It does no work and gives way to nobody: a rule, a switch or a small fixed shape that others have to fit themselves to, for code that feels strict and settled.",
    stands: ["plot", "company"],
    rank: [0, 0.6],
    often: 0.55,
    speaks: { keeps: 1.9, shapes: 1.3, needed: 0.4, tells: -2, acts: -0.3 },
    copies: 5,
    body: {
      stature: "hard",
      foot: [0.6, 1, 1.6, 2.6, 4],
      reach: [0.7, 1.2, 1.9, 3, 4.6],
      maxSlope: 0.65,
      grounding: "drape",
    },
    choices: {
      form: {
        ask: "How did this stone come to be here?",
        options: {
          boulders:
            "A broad old stone, rounded by ice and left behind. It was here before anyone and asks for nothing.",
          slabs:
            "Broad bedrock breaking through the turf in tilted layers: the bones of the land, what everything else rests on.",
          mossy:
            "Old forest stones asleep under moss and fern, quiet, damp and forgotten in the kindest way.",
          wall: "Dry-stone work fitted by patient hands, to keep one thing apart from another.",
          standing:
            "Raised on end long ago, tall and alone, to be seen and remembered, though nobody says by whom.",
          cairn:
            "Piled up by many passing hands, one after another, to mark a way or keep something safe.",
          steps:
            "Low flat stones a stride apart, worn by feet and by water, that lead you quietly from one place to the next.",
        },
        near: {
          garden: {
            wall: 0.4,
            steps: 0.4,
            cairn: -0.6,
            standing: -0.6,
            slabs: -0.6,
          },
          water: { mossy: 0.4 },
          wood: { mossy: 0.4 },
          path: { wall: 0.25, cairn: 0.25 },
        },
      },
      stone: {
        ask: "What stone is it?",
        options: {
          gray: "Plain gray field stone, honest, light and quiet, with a little lichen, for a setting or a switch.",
          warm: "Tawny sandstone, mellow, dry and sunlit, for a shape or a type that other code uses.",
          cool: "Blue-gray stone, severe and clear, that has lain in the open wind and rain, for a law that nobody gets round.",
        },
      },
    },
  },
  {
    id: "hives",
    says: "Beehives. Many small workers fly out to everything in flower nearby, look into it, and come home with word of how it is.",
    often: 0.5,
    speaks: { checks: 3, needs: 1 },
    most: 2,
    stands: ["garden"],
    rank: [0, 0.6],
    copies: 3,
    choices: {},
    body: {
      stature: "hard",
      foot: [1.1, 1.1, 1.1, 1.1, 1.1],
      reach: [1.1, 1.1, 1.1, 1.1, 1.1],
      maxSlope: 0.26,
      grounding: "terrace",
    },
  },
  {
    id: "well",
    says: "The well. Everybody in the house comes to it, many times a day, and would be lost without it.",
    often: 0.4,
    speaks: { needed: 3, checks: -2 },
    most: 1,
    stands: ["garden"],
    rank: [0, 1],
    copies: 3,
    choices: {},
    body: {
      stature: "hard",
      foot: [1, 1, 1, 1, 1],
      reach: [1, 1, 1, 1, 1],
      maxSlope: 0.26,
      grounding: "terrace",
    },
  },
  {
    id: "bench",
    says: "A bench by the wall. It does no work. Its shape alone says how one may sit, and whoever comes fits themselves to it.",
    often: 0.6,
    speaks: { shapes: 3, acts: -1 },
    most: 1,
    stands: ["garden"],
    rank: [0, 0.6],
    copies: 3,
    choices: {},
    body: {
      stature: "hard",
      foot: [0.85, 0.85, 0.85, 0.85, 0.85],
      reach: [0.85, 0.85, 0.85, 0.85, 0.85],
      maxSlope: 0.26,
      grounding: "terrace",
    },
  },
  {
    id: "washing",
    says: "Washing on a line. The same work done to one thing after another, in a row, in the open air.",
    often: 0.7,
    speaks: { acts: 1.2, long: 1 },
    most: 1,
    stands: ["garden"],
    rank: [0, 0.6],
    copies: 3,
    choices: {},
    body: {
      stature: "hard",
      foot: [1.75, 1.75, 1.75, 1.75, 1.75],
      reach: [1.75, 1.75, 1.75, 1.75, 1.75],
      maxSlope: 0.26,
      grounding: "terrace",
    },
  },
  {
    id: "vegetables",
    says: "A vegetable bed. Rows of one sort beside rows of another, labeled and kept in order, which the kitchen lives on.",
    often: 0.7,
    speaks: { keeps: 2.5, tells: 1 },
    most: 1,
    stands: ["garden"],
    rank: [0, 0.6],
    copies: 3,
    choices: {},
    body: {
      stature: "hard",
      foot: [1.7, 1.7, 1.7, 1.7, 1.7],
      reach: [1.7, 1.7, 1.7, 1.7, 1.7],
      maxSlope: 0.26,
      grounding: "terrace",
    },
  },
  {
    id: "woodpile",
    says: "A woodpile. Made up beforehand and stacked close, to be taken from piece by piece whenever it is needed.",
    often: 0.6,
    speaks: { keeps: 1.5, needed: 1 },
    most: 1,
    stands: ["garden"],
    rank: [0, 0.6],
    copies: 3,
    choices: {},
    body: {
      stature: "hard",
      foot: [1, 1, 1, 1, 1],
      reach: [1, 1, 1, 1, 1],
      maxSlope: 0.26,
      grounding: "terrace",
    },
  },
  {
    id: "barrow",
    says: "A wheelbarrow. It fetches things from somewhere else and brings them where they are wanted.",
    often: 0.5,
    speaks: { needs: 3 },
    most: 1,
    stands: ["garden"],
    rank: [0, 0.6],
    copies: 3,
    choices: {},
    body: {
      stature: "hard",
      foot: [0.8, 0.8, 0.8, 0.8, 0.8],
      reach: [0.8, 0.8, 0.8, 0.8, 0.8],
      maxSlope: 0.26,
      grounding: "terrace",
    },
  },
  {
    id: "apple",
    says: "An apple tree. It has taken years to grow, stands on its own, and gives something back again and again.",
    often: 1,
    speaks: { acts: 1, weight: 1.5 },
    most: 3,
    stands: ["garden"],
    rank: [0, 1],
    copies: 3,
    choices: {},
    body: {
      stature: "crown",
      foot: [0.5, 0.5, 0.5, 0.5, 0.5],
      reach: [1.7, 1.7, 1.7, 1.7, 1.7],
    },
  },
];

const PALETTES: readonly PaletteChoice[] = [
  {
    id: "garden",
    doc: "A garden: blue-green shade, cream light, a deep teal summer sky. Tended, sheltered, at home. For code that people use every day and that is looked after like a home.",
  },
  {
    id: "forest",
    doc: "Deep old forest: green air, moss lit yellow where the sun finds a way down, mauve bark, soft damp stone. Hushed and very old. For old code that lies in the shade and that few enter.",
  },
  {
    id: "moor",
    doc: "High moor: green-gold grass and heather under a wide thin sky, blue-gray stone, gray lime and silver thatch, blue cloud shade. Open, windy, far-seeing. For spare, strict code on which much rests.",
  },
  {
    id: "orchard",
    doc: "Orchard in blossom: crowns of pink and cream with lilac shade, tender yellow-green grass, a milky spring sky. Gentle, hopeful, humming. For visual craft, catalogs, interactive features, creative modules, docs, or domain collections that make the project shine.",
  },
  {
    id: "lake",
    doc: "Lake and coast: clean light thrown up from wide water, aqua air, silver-green leaves, limewash, pale sand. Fresh and awake. For code that is open to the outside: it takes in, serves and shows.",
  },
  {
    id: "hill",
    doc: "Golden late summer hill: ripe grass, olive leaves, violet-blue shade, honey light and tall cream clouds. Slow, generous, a little wistful. For broad, ripe code in which the main work is done.",
  },
];

export const CATALOG: Catalog = { blocks: BLOCKS, palettes: PALETTES };
