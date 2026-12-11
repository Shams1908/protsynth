/**
 * Clearly labeled DEMO / mock datasets for ProtSynth initial frontend foundation.
 *
 * All records below use real biological identifiers and accurate domain metadata
 * strictly for UI preview/demonstration until live FastAPI ingestion endpoints
 * (`/api/v1/proteins/search`, `/api/v1/proteins/{id}`) are connected end-to-end.
 */

import { DEFAULT_CHAIN_PALETTE } from "@/lib/chain-colors";
import type {
  AiInsightPreview,
  ChatMessageItem,
  DashboardMetric,
  ProteinCatalogItem,
  TrendDataPoint,
  TrendTimeframe,
} from "@/types/protsynth";

export const DEMO_DASHBOARD_METRICS: DashboardMetric[] = [
  {
    id: "proteins-analyzed",
    label: "Proteins Analyzed",
    value: "14,820",
    delta: "+12.4%",
    deltaPositive: true,
    subtitle: "DEMO • Multi-organism targets",
    isDemo: true,
  },
  {
    id: "structure-coverage",
    label: "Structure Coverage",
    value: "91.8%",
    delta: "+3.2%",
    deltaPositive: true,
    subtitle: "DEMO • RCSB PDB + AlphaFold",
    isDemo: true,
  },
  {
    id: "protein-interactions",
    label: "Protein Interactions",
    value: "68,450",
    delta: "+8.7%",
    deltaPositive: true,
    subtitle: "DEMO • Mapped interface contacts",
    isDemo: true,
  },
  {
    id: "avg-response-time",
    label: "Average Response Time",
    value: "142 ms",
    delta: "-18 ms",
    deltaPositive: true,
    subtitle: "DEMO • Query & structure pipeline",
    isDemo: true,
  },
];

export const DEMO_TREND_DATA: Record<TrendTimeframe, TrendDataPoint[]> = {
  "7D": [
    { label: "Mon", analyzed: 310, coverage: 89.4 },
    { label: "Tue", analyzed: 365, coverage: 90.1 },
    { label: "Wed", analyzed: 342, coverage: 90.3 },
    { label: "Thu", analyzed: 428, coverage: 91.0 },
    { label: "Fri", analyzed: 465, coverage: 91.4 },
    { label: "Sat", analyzed: 440, coverage: 91.5 },
    { label: "Sun", analyzed: 512, coverage: 91.8 },
  ],
  "30D": [
    { label: "W1", analyzed: 1680, coverage: 87.9 },
    { label: "W2", analyzed: 1920, coverage: 88.8 },
    { label: "W3", analyzed: 2150, coverage: 89.7 },
    { label: "W4", analyzed: 2490, coverage: 90.6 },
    { label: "W5", analyzed: 2740, coverage: 91.2 },
    { label: "Now", analyzed: 3010, coverage: 91.8 },
  ],
  "90D": [
    { label: "Oct 1", analyzed: 4120, coverage: 84.2 },
    { label: "Oct 15", analyzed: 4890, coverage: 85.6 },
    { label: "Nov 1", analyzed: 5430, coverage: 87.1 },
    { label: "Nov 15", analyzed: 6210, coverage: 88.5 },
    { label: "Dec 1", analyzed: 7180, coverage: 90.4 },
    { label: "Dec 11", analyzed: 8240, coverage: 91.8 },
  ],
};

export const DEMO_PROTEIN_CATALOG: ProteinCatalogItem[] = [
  {
    id: "4hhb",
    pdbId: "4HHB",
    uniprotId: "P69905 / P68871",
    name: "Human Deoxyhemoglobin Heterotetramer",
    shortName: "Hemoglobin (α2β2)",
    organism: "Homo sapiens",
    molecularWeightKda: 64.45,
    sequenceLength: 574,
    resolutionAngstrom: 1.74,
    experimentalMethod: "X-RAY DIFFRACTION",
    structureType: "experimental",
    functionSummary:
      "Cooperative oxygen transport metalloprotein assembling two alpha and two beta globin chains coordinated to heme prosthetic groups.",
    description:
      "Human adult hemoglobin (HbA) is an allosteric α2β2 heterotetrameric oxygen-transport metalloprotein in erythrocytes. Oxygen binding induces a quaternary T-to-R state transition mediated across the α1β2 and α2β1 dimer interfaces.",
    biologicalProcess: [
      "Oxygen & carbon dioxide transport",
      "Allosteric heme-iron coordination",
      "Nitric oxide vascular regulation",
      "Erythrocyte gas exchange",
    ],
    catalyticOrBindingSites: [
      {
        label: "Proximal Histidine Heme Coordination",
        residues: "His87 (Chain A/C), His92 (Chain B/D)",
        chainId: "A",
        description: "Fifth coordination bond directly linking ferrous heme iron (Fe2+) to the F-helix.",
      },
      {
        label: "Distal Oxygen Pocket",
        residues: "His58, Val62 (Chain A) / His63, Val67 (Chain B)",
        chainId: "B",
        description: "Stabilizes bound O2 via hydrogen bonding and sterically discriminates against CO.",
      },
      {
        label: "2,3-BPG Allosteric Cleft",
        residues: "His2, Lys82, His143",
        chainId: "D",
        description: "Central positively charged cavity stabilizing the deoxy T-state conformation.",
      },
    ],
    chains: [
      {
        chainId: "A",
        name: "Hemoglobin Subunit Alpha-1",
        region: "Globin Fold (Helices A–H)",
        residueRange: "1–141",
        residueCount: 141,
        defaultColor: DEFAULT_CHAIN_PALETTE[0]!,
        role: "Oxygen-binding alpha globin protomer 1",
      },
      {
        chainId: "B",
        name: "Hemoglobin Subunit Beta-1",
        region: "Globin Fold + 2,3-BPG Pocket",
        residueRange: "1–146",
        residueCount: 146,
        defaultColor: DEFAULT_CHAIN_PALETTE[1]!,
        role: "Allosteric beta globin protomer 1",
      },
      {
        chainId: "C",
        name: "Hemoglobin Subunit Alpha-2",
        region: "Symmetry Alpha Globin Domain",
        residueRange: "1–141",
        residueCount: 141,
        defaultColor: DEFAULT_CHAIN_PALETTE[2]!,
        role: "Oxygen-binding alpha globin protomer 2",
      },
      {
        chainId: "D",
        name: "Hemoglobin Subunit Beta-2",
        region: "Symmetry Beta Globin Domain",
        residueRange: "1–146",
        residueCount: 146,
        defaultColor: DEFAULT_CHAIN_PALETTE[3]!,
        role: "Allosteric beta globin protomer 2",
      },
    ],
    secondaryStructures: [
      {
        type: "Helix",
        label: "A–E Globin Helical Bundle",
        range: "Val3–Lys61",
        chainId: "A",
        notes: "Forms hydrophobic pocket surrounding the porphyrin ring.",
      },
      {
        type: "Helix",
        label: "F-Helix (Proximal Heme Helix)",
        range: "Leu80–His92",
        chainId: "B",
        notes: "Transmits iron-porphyrin doming motion across subunit interfaces.",
      },
      {
        type: "Domain",
        label: "α1β2 Sliding Allosteric Interface",
        range: "Thr38–Tyr42 / Asp99–Asn102",
        chainId: "C",
        notes: "Key quaternary switch region shifting during T-to-R oxygenation.",
      },
      {
        type: "Helix",
        label: "G–H C-Terminal Helical Pair",
        range: "Asp99–His146",
        chainId: "D",
        notes: "Anchors inter-dimer salt bridges in the tense deoxy state.",
      },
    ],
    sequencePreview:
      "VLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR",
    tags: ["Tetramer", "Metalloprotein", "Allosteric", "Oxygen Transport"],
    interactionsCount: 48,
    confidenceScore: 0.99,
    lastUpdated: "2026-12-10",
  },
  {
    id: "1tup",
    pdbId: "1TUP",
    uniprotId: "P04637",
    name: "Cellular Tumor Antigen p53 Core Complex",
    shortName: "Tumor Suppressor p53",
    organism: "Homo sapiens",
    molecularWeightKda: 68.12,
    sequenceLength: 393,
    resolutionAngstrom: 2.2,
    experimentalMethod: "X-RAY DIFFRACTION",
    structureType: "experimental",
    functionSummary:
      "Sequence-specific DNA-binding transcription factor regulating cell-cycle arrest, DNA repair, and apoptosis.",
    description:
      "The p53 core DNA-binding domain adopts an immunoglobulin-like beta-sandwich scaffold supporting loop-sheet-helix and zinc-coordinated motifs that recognize consensus response elements. Missense hotspot mutations cluster directly within the DNA contact surface.",
    biologicalProcess: [
      "DNA damage checkpoint signaling",
      "Transcriptional activation",
      "Apoptotic pathway regulation",
      "Genomic stability maintenance",
    ],
    catalyticOrBindingSites: [
      {
        label: "Zn2+ Structural Coordination Site",
        residues: "Cys176, His179, Cys238, Cys242",
        chainId: "A",
        description: "Tetrahedral zinc coordination stabilizing L2 and L3 DNA-binding loops.",
      },
      {
        label: "Major Groove Recognition Helix",
        residues: "Lys120, Ser241, Arg273, Ala276, Arg280",
        chainId: "B",
        description: "Direct base-specific and phosphate-backbone contacts with target DNA.",
      },
    ],
    chains: [
      {
        chainId: "A",
        name: "p53 Core Domain Protomer A",
        region: "β-Sandwich + L2/L3 Zn Loop",
        residueRange: "94–292",
        residueCount: 199,
        defaultColor: DEFAULT_CHAIN_PALETTE[0]!,
        role: "Non-specific DNA-associated p53 core subunit",
      },
      {
        chainId: "B",
        name: "p53 Core Domain Protomer B",
        region: "Sequence-Specific DNA Interface",
        residueRange: "94–292",
        residueCount: 199,
        defaultColor: DEFAULT_CHAIN_PALETTE[1]!,
        role: "Consensus half-site bound p53 core subunit",
      },
      {
        chainId: "C",
        name: "p53 Core Domain Protomer C",
        region: "Crystal Packing Core Subunit",
        residueRange: "94–292",
        residueCount: 199,
        defaultColor: DEFAULT_CHAIN_PALETTE[2]!,
        role: "Auxiliary symmetry-related p53 core subunit",
      },
      {
        chainId: "E",
        name: "Consensus DNA Duplex Strand 1",
        region: "Major/Minor Groove Target",
        residueRange: "1–21",
        residueCount: 21,
        defaultColor: DEFAULT_CHAIN_PALETTE[4]!,
        role: "5'-3' oligonucleotide response element",
      },
      {
        chainId: "F",
        name: "Consensus DNA Duplex Strand 2",
        region: "Complementary Duplex Strand",
        residueRange: "1–21",
        residueCount: 21,
        defaultColor: DEFAULT_CHAIN_PALETTE[5]!,
        role: "3'-5' complementary oligonucleotide",
      },
    ],
    secondaryStructures: [
      {
        type: "Sheet",
        label: "Antiparallel β-Sandwich Scaffold",
        range: "Ser110–Thr256",
        chainId: "B",
        notes: "Provides rigid thermodynamic framework for DNA recognition loops.",
      },
      {
        type: "Helix",
        label: "H2 Recognition Helix",
        range: "Pro278–Glu287",
        chainId: "B",
        notes: "Docks directly into the DNA major groove.",
      },
      {
        type: "Turn",
        label: "L3 Minor Groove Contact Loop",
        range: "Met237–Pro250",
        chainId: "B",
        notes: "Harbors R248 hotspot residue entering the DNA minor groove.",
      },
    ],
    sequencePreview:
      "SSSVPSQKTYQGSYGFRLGFLHSGTAKSVTCTYSPALNKMFCQLAKTCPVQLWVDSTPPPGTRVRAMAIYKQSQHMTEVVRRCPHHERCSDSDGLAPPQHLIRVEGNLRVEYLDDRNTFRHSVVVPYEPPEVGSDCTTIHYNYMCNSSCMGGMNRRPILTIITLEDSSGNLLGRNSFEVRVCACPGRDRRTEEENLR",
    tags: ["Oncology Target", "Transcription Factor", "Zn-Binding", "Protein-DNA"],
    interactionsCount: 312,
    confidenceScore: 0.98,
    lastUpdated: "2026-12-09",
  },
  {
    id: "6vxx",
    pdbId: "6VXX",
    uniprotId: "P0DTC2",
    name: "Viral Spike Glycoprotein Homotrimer",
    shortName: "Spike Ectodomain Trimer",
    organism: "Severe acute respiratory syndrome coronavirus 2",
    molecularWeightKda: 438.3,
    sequenceLength: 1281,
    resolutionAngstrom: 2.8,
    experimentalMethod: "ELECTRON MICROSCOPY",
    structureType: "experimental",
    functionSummary:
      "Class I viral fusion homotrimeric glycoprotein mediating host receptor engagement and membrane fusion.",
    description:
      "Closed-conformation cryo-EM structure of the prefusion ectodomain trimer comprising three identical S1/S2 protomers. Each protomer features an N-terminal domain (NTD), receptor-binding domain (RBD), and central helical fusion machinery.",
    biologicalProcess: [
      "Host receptor recognition",
      "Class I membrane fusion",
      "Conformational RBD up/down gating",
    ],
    catalyticOrBindingSites: [
      {
        label: "Receptor-Binding Motif (RBM)",
        residues: "Asn437–Tyr508",
        chainId: "A",
        description: "Concave surface mediating high-affinity host ACE2 peptidase domain contact.",
      },
      {
        label: "Central Heptad Repeat Core (HR1/CH)",
        residues: "Lys912–Glu1031",
        chainId: "B",
        description: "Three-helix bundle driving post-cleavage six-helix fusion rearrangement.",
      },
    ],
    chains: [
      {
        chainId: "A",
        name: "Spike Protomer A",
        region: "NTD + RBD (Down) + S2 Core",
        residueRange: "27–1147",
        residueCount: 1121,
        defaultColor: DEFAULT_CHAIN_PALETTE[0]!,
        role: "Trimer subunit A in closed prefusion state",
      },
      {
        chainId: "B",
        name: "Spike Protomer B",
        region: "NTD + RBD (Down) + S2 Core",
        residueRange: "27–1147",
        residueCount: 1121,
        defaultColor: DEFAULT_CHAIN_PALETTE[1]!,
        role: "Trimer subunit B stabilizing inter-protomer RBD apex",
      },
      {
        chainId: "C",
        name: "Spike Protomer C",
        region: "NTD + RBD (Down) + S2 Core",
        residueRange: "27–1147",
        residueCount: 1121,
        defaultColor: DEFAULT_CHAIN_PALETTE[2]!,
        role: "Trimer subunit C completing 3-fold symmetry axis",
      },
    ],
    secondaryStructures: [
      {
        type: "Sheet",
        label: "NTD Galectin-Like β-Sandwich",
        range: "Ser27–Leu303",
        chainId: "A",
        notes: "Peripheral antigenic supersite domain.",
      },
      {
        type: "Domain",
        label: "Receptor-Binding Domain (RBD)",
        range: "Arg319–Phe541",
        chainId: "B",
        notes: "Twisted five-stranded antiparallel beta sheet with extended RBM loop.",
      },
      {
        type: "Helix",
        label: "S2 Central Helix Bundle",
        range: "Lys986–Cys1032",
        chainId: "C",
        notes: "Contains Pro986/Pro987 prefusion-stabilizing mutations.",
      },
    ],
    sequencePreview:
      "MFVFLVLLPLVSSQCVNLTTRTQLPPAYTNSFTRGVYYPDKVFRSSVLHSTQDLFLPFFSNVTWFHAIHVSGTNGTKRFDNPVLPFNDGVYFASTEKSNIIRGWIFGTTLDSKTQSLLIVNNATNVVIKVCEFQFCNDPFLGVYYHKNNKSWMESEFRVYSSANNCTFEYVSQPFLMDLEGKQGNFKNLREFVFKNIDGYFKIYSKHTPINLVRDLPQGFSALEPLVDLPIGINITRFQTLLALHRSYLTPGDSSSGWTAGAAAYYVGYLQPRTFLLKYNENGTITDAVDCALDPLSETKCTLKSFTVEKGIYQTSNFRVQPTESIVRFPNITNLCPFGEVFNATRFASVYAWNRKRISNCVADYSVLYNSASFSTFKCYGVSPTKLNDLCFTNVYADSFVIRGDEVRQIAPGQTGKIADYNYKLPDDFTGCVIAWNSNNLDSKVGGNYNYLYRLFRKSNLKPFERDISTEIYQAGSTPCNGVEGFNCYFPLQSYGFQPTNGVGYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNFNFNGLTGTGVLTESNKKFLPFQQFGRDIADTTDAVRDPQTLEILDITPCSFGGVSVITPGTNTSNQVAVLYQDVNCTEVPVAIHADQLTPTWRVYSTGSNVFQTRAGCLIGAEHVNNSYECDIPIGAGICASYQTQTNSPRRARSVASQSIIAYTMSLGAENSVAYSNNSIAIPTNFTISVTTEILPVSMTKTSVDCTMYICGDSTECSNLLLQYGSFCTQLNRALTGIAVEQDKNTQEVFAQVKQIYKTPPIKDFGGFNFSQILPDPSKPSKRSFIEDLLFNKVTLADAGFIKQYGDCLGDIAARDLICAQKFNGLTVLPPLLTDEMIAQYTSALLAGTITSGWTFGAGAALQIPFAMQMAYRFNGIGVTQNVLYENQKLIANQFNSAIGKIQDSLSSTASALGKLQDVVNQNAQALNTLVKQLSSNFGAISSVLNDILSRLDPPEAEVQIDRLITGRLQSLQTYVTQQLIRAAEIRASANLAATKMSECVLGQSKRVDFCGKGYHLMSFPQSAPHGVVFLHVTYVPAQEKNFTTAPAICHDGKAHFPREGVFVSNGTHWFVTQRNFYEPQIITTDNTFVSGNCDVVIGIVNNTVYDPLQPELDSFKEELDKYFKNHTSPDVDLGDISGINASVVNIQKEIDRLNEVAKNLNESLIDLQELGKYEQYIKWP",
    tags: ["Cryo-EM", "Homotrimer", "Membrane Fusion", "Glycoprotein"],
    interactionsCount: 129,
    confidenceScore: 0.96,
    lastUpdated: "2026-12-08",
  },
  {
    id: "1ema",
    pdbId: "1EMA",
    uniprotId: "P42212",
    name: "Green Fluorescent Protein (S65T Variant)",
    shortName: "GFP β-Barrel",
    organism: "Aequorea victoria",
    molecularWeightKda: 26.87,
    sequenceLength: 238,
    resolutionAngstrom: 1.9,
    experimentalMethod: "X-RAY DIFFRACTION",
    structureType: "experimental",
    functionSummary:
      "Autocatalytic bioluminescent reporter forming an 11-stranded beta-barrel shielding an internal p-HBI fluorophore.",
    description:
      "GFP folds into a rigid 11-stranded β-can cylinder traversed by a central α-helix carrying the autocatalytically cyclized Ser65-Tyr66-Gly67 chromophore. Exclusion of bulk solvent prevents non-radiative quenching.",
    biologicalProcess: [
      "Bioluminescence resonance energy transfer",
      "Autocatalytic chromophore maturation",
    ],
    catalyticOrBindingSites: [
      {
        label: "Internal Fluorophore Triad",
        residues: "Thr65–Tyr66–Gly67 + Arg96, Glu222",
        chainId: "A",
        description: "Catalyzes post-translational cyclization and proton-wire excited-state transfer.",
      },
    ],
    chains: [
      {
        chainId: "A",
        name: "GFP 11-Strand β-Barrel",
        region: "β-Can + Central Chromophore Helix",
        residueRange: "2–230",
        residueCount: 229,
        defaultColor: DEFAULT_CHAIN_PALETTE[0]!,
        role: "Fluorescent β-barrel monomer",
      },
    ],
    secondaryStructures: [
      {
        type: "Sheet",
        label: "11-Stranded Cylindrical β-Barrel",
        range: "Val11–Thr225",
        chainId: "A",
        notes: "Solvent-shielding shell around the central chromophore cavity.",
      },
      {
        type: "Helix",
        label: "Central Coaxial Chromophore Helix",
        range: "Trp57–Leu72",
        chainId: "A",
        notes: "Positions residues 65–67 for cyclization and oxidation.",
      },
    ],
    sequencePreview:
      "MSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTFGYGVQCFARYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK",
    tags: ["β-Barrel", "Biosensor", "Fluorophore", "Construct Reporter"],
    interactionsCount: 24,
    confidenceScore: 0.99,
    lastUpdated: "2026-12-07",
  },
  {
    id: "3j3q",
    pdbId: "2HYY",
    uniprotId: "P00519",
    name: "BCR-ABL1 Tyrosine Kinase Catalytic Domain",
    shortName: "ABL1 Kinase Domain",
    organism: "Homo sapiens",
    molecularWeightKda: 124.8,
    sequenceLength: 1130,
    resolutionAngstrom: 2.4,
    experimentalMethod: "X-RAY DIFFRACTION",
    structureType: "experimental",
    functionSummary:
      "Non-receptor tyrosine-protein kinase governing cytoskeletal remodeling, cell division, and DNA-damage survival.",
    description:
      "Tetrameric asymmetric unit of human c-Abl tyrosine kinase domain adopting the DFG-out inactive conformation bound within the ATP-binding cleft between the N-terminal β-lobe and C-terminal α-helical lobe.",
    biologicalProcess: [
      "Peptidyl-tyrosine phosphorylation",
      "ATP cleft conformational switching",
      "Intracellular signal transduction",
    ],
    catalyticOrBindingSites: [
      {
        label: "ATP Hinge & Gatekeeper Pocket",
        residues: "Thr315, Glu316, Phe317, Met318",
        chainId: "A",
        description: "Controls inhibitor selectivity; T315I confers steric resistance.",
      },
      {
        label: "DFG Activation Loop Motif",
        residues: "Asp381–Phe382–Gly383",
        chainId: "B",
        description: "Flips between active Mg2+-coordinating DFG-in and inactive DFG-out states.",
      },
    ],
    chains: [
      {
        chainId: "A",
        name: "ABL1 Kinase Domain Chain A",
        region: "N-Lobe + C-Lobe Catalytic Cleft",
        residueRange: "229–500",
        residueCount: 272,
        defaultColor: DEFAULT_CHAIN_PALETTE[0]!,
        role: "Catalytic kinase subunit A",
      },
      {
        chainId: "B",
        name: "ABL1 Kinase Domain Chain B",
        region: "N-Lobe + C-Lobe Catalytic Cleft",
        residueRange: "229–500",
        residueCount: 272,
        defaultColor: DEFAULT_CHAIN_PALETTE[1]!,
        role: "Catalytic kinase subunit B",
      },
      {
        chainId: "C",
        name: "ABL1 Kinase Domain Chain C",
        region: "N-Lobe + C-Lobe Catalytic Cleft",
        residueRange: "229–500",
        residueCount: 272,
        defaultColor: DEFAULT_CHAIN_PALETTE[2]!,
        role: "Catalytic kinase subunit C",
      },
      {
        chainId: "D",
        name: "ABL1 Kinase Domain Chain D",
        region: "N-Lobe + C-Lobe Catalytic Cleft",
        residueRange: "229–500",
        residueCount: 272,
        defaultColor: DEFAULT_CHAIN_PALETTE[3]!,
        role: "Catalytic kinase subunit D",
      },
    ],
    secondaryStructures: [
      {
        type: "Sheet",
        label: "N-Terminal 5-Strand β-Lobe + P-Loop",
        range: "Lys247–Val304",
        chainId: "A",
        notes: "Glycine-rich phosphate-binding loop clamps nucleotide phosphates.",
      },
      {
        type: "Helix",
        label: "αC Regulatory Helix",
        range: "Glu281–Met290",
        chainId: "A",
        notes: "Forms conserved Lys271–Glu286 catalytic salt bridge.",
      },
      {
        type: "Turn",
        label: "Activation Loop (A-Loop)",
        range: "Asp381–Pro402",
        chainId: "B",
        notes: "Tyr393 phosphorylation stabilizes open substrate-competent state.",
      },
    ],
    sequencePreview:
      "SPNYDKWEMERTDITMKHKLGGGQYGEVYEGVWKKYSLTVAVKTLKEDTMEVEEFLKEAAVMKEIKHPNLVQLLGVCTREPPFYIITEFMTYGNLLDYLRECNRQEVNAVVLLYMATQISSAMEYLEKKNFIHRDLAARNCLVGENHLVKVADFGLSRLMTGDTYTAHAGAKFPIKWTAPESLAYNKFSIKSDVWAFGVLLWEIATYGMSPYPGIDLSQVYELLEKDYRMERPEGCPEKVYELMRACWQWNPSDRPSFAEIHQAFETMFQ",
    tags: ["Kinase", "DFG-Out", "Drug Discovery", "ATP Cleft"],
    interactionsCount: 186,
    confidenceScore: 0.97,
    lastUpdated: "2026-12-06",
  },
];

export const DEMO_RECENT_SEARCHES: string[] = [
  "4HHB • Hemoglobin α2β2",
  "P04637 • TP53 DNA-binding",
  "6VXX • Spike Ectodomain",
  "ABL1 T315I gatekeeper",
  "1EMA • GFP S65T construct",
];

export const DEMO_AI_INSIGHTS: AiInsightPreview[] = [
  {
    id: "insight-1",
    proteinId: "4hhb",
    pdbId: "4HHB",
    title: "Quaternary α1β2 Allosteric Switch Stability",
    summary:
      "Salt-bridge network across Chain A (Tyr42) and Chain D (Asp99) governs T-state oxygen affinity; truncations beyond His146 abolish Bohr-effect cooperativity.",
    confidence: 0.94,
    category: "Allosteric Regulation",
    isDemo: true,
  },
  {
    id: "insight-2",
    proteinId: "1tup",
    pdbId: "1TUP",
    title: "Zn2+-Depleted L2/L3 Loop Unfolding Risk",
    summary:
      "Construct expression of p53 (94–292) at >25 °C without ZnSO4 supplementation reduces soluble yield due to Cys176/His179 coordination loss.",
    confidence: 0.91,
    category: "Construct Stability",
    isDemo: true,
  },
];

export const SUGGESTED_CHAT_QUESTIONS: string[] = [
  "What is the function of this protein?",
  "Explain the secondary structure.",
  "What are the important binding regions?",
  "Compare these two proteins.",
];

export const INITIAL_MOCK_CHAT_MESSAGES: ChatMessageItem[] = [
  {
    id: "msg-welcome-1",
    role: "assistant",
    timestamp: "16:30",
    isMockResponse: true,
    content:
      "Welcome to the ProtSynth Structural Intelligence Assistant (Mock Preview Mode). Select a target or ask about quaternary assemblies, secondary structure topology, binding pockets, or construct boundaries.",
  },
  {
    id: "msg-user-1",
    role: "user",
    timestamp: "16:32",
    content: "Explain the quaternary chain organization and heme coordination of Human Hemoglobin (4HHB).",
  },
  {
    id: "msg-assistant-1",
    role: "assistant",
    timestamp: "16:32",
    isMockResponse: true,
    content:
      "Human deoxyhemoglobin (**PDB: 4HHB**) assembles as a 64.45 kDa **α2β2 heterotetramer** composed of four distinct globin chains:\n\n• **Chains A & C (Alpha-1 / Alpha-2, 141 aa each):** Adopt a 7-helix globin fold coordinating ferrous heme via proximal **His87**.\n• **Chains B & D (Beta-1 / Beta-2, 146 aa each):** Adopt an 8-helix globin fold coordinating heme via proximal **His92** and forming the central **2,3-BPG allosteric cleft** (His2, Lys82, His143).\n\nOxygenation triggers an ~15° rotation between the α1β1 and α2β2 dimers across the sliding α1β2 interface.",
    structurePreview: {
      proteinId: "4hhb",
      pdbId: "4HHB",
      uniprotId: "P69905 / P68871",
      name: "Human Deoxyhemoglobin Heterotetramer",
      organism: "Homo sapiens",
      highlightRegion: "Chains A, B, C, D • Heme Coordination & α1β2 Interface",
      chainsLabel: "4 Chains (A: Lime, B: Cyan, C: Violet, D: Orange)",
    },
    citations: [
      { source: "RCSB PDB", identifier: "4HHB (1.74 Å X-Ray)" },
      { source: "UniProtKB", identifier: "P69905 (HBA_HUMAN)" },
    ],
  },
];

export function findProteinById(idOrPdb: string): ProteinCatalogItem | undefined {
  const normalized = idOrPdb.trim().toLowerCase();
  return DEMO_PROTEIN_CATALOG.find(
    (item) =>
      item.id.toLowerCase() === normalized ||
      item.pdbId.toLowerCase() === normalized ||
      item.uniprotId.toLowerCase().includes(normalized)
  );
}
