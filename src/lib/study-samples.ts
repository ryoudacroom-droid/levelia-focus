import type { McqPackJson, StudyMaterialJson } from "@/types/study";

export const SAMPLE_MCQ_KEY = "sample-mcq-part-1";
export const SAMPLE_STUDY_KEY = "sample-study-part-1";

export const SAMPLE_MCQ_PACK: McqPackJson = {
  type: "mcq",
  title: "Clinical Exam Rapid Fire",
  subtitle: "Sample Pack • 4 High-Yield Questions",
  questions: [
    {
      id: "sq1",
      stem: "During a precordial cardiovascular exam, where is the apex beat normally palpated in a healthy adult?",
      options: [
        "4th intercostal space, right sternal border",
        "5th intercostal space, left midclavicular line",
        "2nd intercostal space, left sternal border",
        "6th intercostal space, left anterior axillary line",
      ],
      correctIndex: 1,
      explanation:
        "The normal point of maximal impulse (apex beat) is located at the left 5th intercostal space at the midclavicular line. Lateral displacement suggests left ventricular dilation or enlargement.",
      highYield:
        "Always check both position (displacement = LV enlargement) and character (heaving = pressure overload, thrusting = volume overload).",
    },
    {
      id: "sq2",
      stem: "Which auscultatory maneuver best accentuates an aortic regurgitation murmur?",
      options: [
        "Left lateral decubitus position with the bell at the apex",
        "Supine with deep inspiration at the tricuspid area",
        "Sitting forward in full expiration with the diaphragm at the left sternal border",
        "Passive leg raise while listening at the right base",
      ],
      correctIndex: 2,
      explanation:
        "Early diastolic murmurs of aortic regurgitation are high-pitched and soft. Sitting the patient forward brings the aortic root closer to the chest wall, and full expiration decreases lung interference.",
      highYield:
        "Use the diaphragm for high-pitched murmurs (AR, MR, AS) and the bell lightly at the apex for low-pitched rumbles (MS, S3/S4).",
    },
    {
      id: "sq3",
      stem: "A patient has fine end-inspiratory crackles at both lung bases that do not clear with coughing. What is the classic underlying process?",
      options: [
        "Bronchial mucus plugging in large airways",
        "Interstitial pulmonary fibrosis or pulmonary edema",
        "Localized pleural friction from pleurisy",
        "Upper airway obstruction above the vocal cords",
      ],
      correctIndex: 1,
      explanation:
        "Fine Velcro-like late inspiratory crackles that persist after coughing occur when collapsed alveoli and small airways snap open during inspiration—typical of interstitial fibrosis or heart failure edema.",
      highYield:
        "Crackles that clear with coughing usually come from secretions in larger airways rather than true alveolar/interstitial disease.",
    },
    {
      id: "sq4",
      stem: "Which finding is most characteristic of a lower motor neuron (LMN) lesion compared with an upper motor neuron (UMN) lesion?",
      options: [
        "Spasticity with clasp-knife rigidity",
        "Brisk hyperreflexia and clonus",
        "Positive Babinski (upgoing plantar) response",
        "Muscle fasciculations and flaccid hypotonia",
      ],
      correctIndex: 3,
      explanation:
        "LMN lesions interrupt the final common pathway directly to skeletal muscle, causing weakness, flaccidity/hypotonia, hyporeflexia, marked wasting, and fasciculations.",
      highYield:
        "UMN = hypertonia, hyperreflexia, Babinski (+), no fasciculations. LMN = hypotonia, hyporeflexia, marked atrophy, fasciculations.",
    },
  ],
};

export const SAMPLE_STUDY_MATERIAL_PACK: StudyMaterialJson = {
  type: "study",
  title: "Cardiorespiratory Bedside Notes",
  subtitle: "Sample Pack • 3 Interactive Reading Pages",
  pages: [
    {
      id: "sp1",
      pageNumber: 1,
      heading: "General Inspection & Hands",
      summary:
        "Before touching the chest, a structured 20-second scan of the bedside and hands reveals key cardiopulmonary clues.",
      blocks: [
        {
          kind: "paragraph",
          title: "Start from the Foot of the Bed",
          content:
            "Observe comfort at rest, respiratory effort, accessory muscle use, skin color, and bedside clues such as oxygen tubing, inhalers, nebulizers, or telemetry leads. A calm, systematic opening anchors your clinical reasoning before you place a stethoscope.",
        },
        {
          kind: "bullets",
          title: "Peripheral Hand Signs to Screen",
          items: [
            "Finger clubbing: loss of Lovibond angle (<160° becomes >180°) seen in fibrosis, bronchiectasis, and cyanotic heart disease.",
            "Peripheral cyanosis & capillary refill (>2 sec suggests reduced perfusion or vasoconstriction).",
            "Splinter hemorrhages, Osler nodes, or Janeway lesions when infective endocarditis is suspected.",
            "CO2 retention flap (asterixis) and palmar erythema in severe hypercapnic respiratory failure.",
          ],
        },
        {
          kind: "callout",
          tone: "high-yield",
          title: "High-Yield Pearl",
          content:
            "If you spot clubbing, immediately check for crackles (fibrosis/bronchiectasis), cyanosis, and murmurs (endocarditis)—clubbing is never caused by uncomplicated COPD alone.",
        },
      ],
    },
    {
      id: "sp2",
      pageNumber: 2,
      heading: "Heart Murmurs Comparison",
      summary:
        "Anchor every murmur by timing (systolic vs diastolic), best location, radiation, and dynamic maneuver.",
      blocks: [
        {
          kind: "table",
          title: "Classic Left-Sided Murmurs",
          headers: ["Murmur", "Timing", "Best Heard / Radiation", "Quality"],
          rows: [
            [
              "Aortic Stenosis (AS)",
              "Ejection systolic",
              "R 2nd ICS → carotids",
              "Harsh crescendo-decrescendo",
            ],
            [
              "Mitral Regurgitation (MR)",
              "Pansystolic",
              "Apex → left axilla",
              "Blowing plateau",
            ],
            [
              "Aortic Regurgitation (AR)",
              "Early diastolic",
              "Left sternal border",
              "High-pitched decrescendo",
            ],
            [
              "Mitral Stenosis (MS)",
              "Mid-diastolic",
              "Apex (left lateral)",
              "Low-pitched rumble",
            ],
          ],
        },
        {
          kind: "callout",
          tone: "warning",
          title: "Common Exam Trap",
          content:
            "A soft S2 with a slow-rising pulse (pulsus parvus et tardus) differentiates severe aortic stenosis from aortic sclerosis, even when both sound loud at the right upper sternal border.",
        },
        {
          kind: "mnemonic",
          title: "Diaphragm vs Bell Shortcut",
          content:
            "STENOSIS of mitral = Soft low rumble → BELL. Everything else shrill & fast (AS, MR, AR) → DIAPHRAGM.",
        },
      ],
    },
    {
      id: "sp3",
      pageNumber: 3,
      heading: "Respiratory Auscultation Essentials",
      summary:
        "Compare symmetrical lung zones top-to-bottom while listening for air entry, breath sound quality, and added sounds.",
      blocks: [
        {
          kind: "paragraph",
          content:
            "Ask the patient to breathe deeply through an open mouth. Compare left and right zones side-by-side anteriorly and posteriorly, finishing with vocal resonance if dullness or bronchial breathing is detected.",
        },
        {
          kind: "bullets",
          title: "Quick Differentiation of Key Patterns",
          items: [
            "Consolidation: dull percussion, bronchial breath sounds, increased vocal resonance, coarse crackles.",
            "Pleural effusion: stony dull percussion, reduced/absent breath sounds, decreased vocal resonance.",
            "Pneumothorax: hyperresonant percussion, absent breath sounds, tracheal deviation away if under tension.",
            "Asthma / COPD flare: prolonged expiration with polyphonic expiratory wheeze.",
          ],
        },
        {
          kind: "callout",
          tone: "info",
          title: "Study Tip",
          content:
            "Mark this page finished below to lock in your Daily Study Material progress and watch your Study Hub Star Meter climb toward 5★ (+20 General EXP).",
        },
      ],
    },
  ],
};
