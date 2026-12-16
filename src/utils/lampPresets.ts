export interface LampSvgPreset {
  id: string;
  name: string;
  subtitle: string;
  recommendedMode: 'cutout' | 'silhouette_shadow';
  svg: string;
}

export const LAMP_SVG_PRESETS: LampSvgPreset[] = [
  {
    id: 'hollow_knight_mask',
    name: 'Cavaleiro Chifrudo',
    subtitle: 'Estilo Hollow Knight · Máscara & Olhos',
    recommendedMode: 'silhouette_shadow',
    svg: `<svg viewBox="0 0 200 220" xmlns="http://www.w3.org/2000/svg">
      <!-- Horned Knight Mask + Flowing Cloak with Glowing Eye Cutouts -->
      <path fill="#111827" fill-rule="evenodd" d="
        M 64 18
        C 46 34, 42 58, 52 78
        C 44 92, 43 114, 52 128
        L 32 198
        L 56 184
        L 72 204
        L 92 186
        L 108 206
        L 128 184
        L 146 202
        L 168 194
        L 148 128
        C 157 114, 156 92, 148 78
        C 158 58, 154 34, 136 18
        C 138 42, 128 56, 118 62
        C 106 58, 94 58, 82 62
        C 72 56, 62 42, 64 18 Z

        M 74 92
        C 83 92, 89 101, 88 112
        C 86 122, 76 126, 68 122
        C 60 117, 60 102, 68 95
        C 70 93, 72 92, 74 92 Z

        M 126 92
        C 128 92, 130 93, 132 95
        C 140 102, 140 117, 132 122
        C 124 126, 114 122, 112 112
        C 111 101, 117 92, 126 92 Z
      "/>
    </svg>`,
  },
  {
    id: 'knight_nail_moon',
    name: 'Cavaleiro & Ferrão',
    subtitle: 'Com espada diagonal e aura lunar',
    recommendedMode: 'cutout',
    svg: `<svg viewBox="0 0 220 220" xmlns="http://www.w3.org/2000/svg">
      <!-- Outer Knight Silhouette with Needle/Nail Sword -->
      <path fill="#111827" fill-rule="evenodd" d="
        M 152 24
        L 166 32
        L 124 114
        C 132 104, 134 86, 126 72
        C 134 54, 132 34, 118 20
        C 119 40, 111 52, 102 57
        C 94 54, 86 54, 78 57
        C 69 52, 61 40, 62 20
        C 48 34, 46 54, 54 72
        C 46 86, 48 106, 56 120
        L 34 196
        L 58 182
        L 78 202
        L 96 184
        L 116 202
        L 136 184
        L 154 196
        L 134 134
        L 178 44
        L 190 36
        L 152 24 Z

        M 74 86
        C 81 86, 86 94, 85 103
        C 83 111, 75 114, 69 110
        C 63 106, 63 94, 69 89
        C 71 87, 72 86, 74 86 Z

        M 106 86
        C 108 86, 109 87, 111 89
        C 117 94, 117 106, 111 110
        C 105 114, 97 111, 95 103
        C 94 94, 99 86, 106 86 Z
      "/>
    </svg>`,
  },
  {
    id: 'cat_crescent_moon',
    name: 'Gato na Lua',
    subtitle: 'Silhueta noturna com lua e estrelas',
    recommendedMode: 'cutout',
    svg: `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <!-- Crescent Moon -->
      <path fill="#111827" d="M 112 22 C 66 24, 32 62, 34 108 C 36 154, 74 188, 120 184 C 146 182, 166 168, 178 148 C 154 162, 122 158, 102 136 C 82 114, 80 78, 98 54 C 108 40, 122 30, 138 26 C 129 23, 121 22, 112 22 Z"/>
      <!-- Sitting Cat Perched inside Crescent -->
      <path fill="#111827" d="
        M 118 82
        L 122 64
        L 130 74
        L 140 74
        L 148 64
        L 152 82
        C 158 90, 156 102, 148 108
        C 154 122, 156 142, 148 158
        L 116 158
        C 112 142, 114 122, 122 108
        C 114 102, 112 90, 118 82 Z
      "/>
      <!-- Hanging Star -->
      <polygon fill="#111827" points="154,36 158,46 169,46 160,53 163,64 154,57 145,64 148,53 139,46 150,46"/>
    </svg>`,
  },
  {
    id: 'wolf_pine_forest',
    name: 'Lobo na Floresta',
    subtitle: 'Lobo uivando com pinheiros',
    recommendedMode: 'cutout',
    svg: `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <!-- Moon Backdrop / Howling Wolf & Pines Unified -->
      <path fill="#111827" d="
        M 30 176
        L 44 126 L 34 126 L 48 92 L 38 92 L 54 56 L 70 92 L 60 92 L 74 126 L 64 126 L 74 162
        C 82 146, 88 128, 92 112
        L 94 94
        L 86 72
        L 96 62
        L 100 44
        L 108 58
        L 116 42
        L 118 64
        L 136 52
        L 139 62
        L 124 78
        C 130 94, 134 112, 132 132
        L 142 162
        L 150 120 L 140 120 L 154 84 L 144 84 L 158 48 L 172 84 L 162 84 L 176 120 L 166 120 L 180 176
        Z
      "/>
    </svg>`,
  },
  {
    id: 'mystic_owl',
    name: 'Coruja Noturna',
    subtitle: 'Coruja com olhos luminosos',
    recommendedMode: 'silhouette_shadow',
    svg: `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <path fill="#111827" fill-rule="evenodd" d="
        M 62 32
        L 78 46
        C 92 42, 108 42, 122 46
        L 138 32
        L 142 58
        C 158 76, 166 108, 156 142
        C 148 164, 128 178, 100 184
        C 72 178, 52 164, 44 142
        C 34 108, 42 76, 58 58
        L 62 32 Z

        M 78 68
        A 14 14 0 1 0 78 96
        A 14 14 0 1 0 78 68 Z

        M 122 68
        A 14 14 0 1 0 122 96
        A 14 14 0 1 0 122 68 Z

        M 100 94
        L 108 106
        L 100 118
        L 92 106 Z
      "/>
    </svg>`,
  },
  {
    id: 'gothic_castle',
    name: 'Castelo Gótico',
    subtitle: 'Torres medievais & janelas',
    recommendedMode: 'cutout',
    svg: `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <path fill="#111827" fill-rule="evenodd" d="
        M 28 182
        L 28 104 L 22 104 L 38 64 L 54 104 L 48 104 L 48 122
        L 68 122 L 68 88 L 60 88 L 76 48 L 92 88 L 84 88 L 84 110
        L 90 110 L 90 74 L 80 74 L 100 22 L 120 74 L 110 74 L 110 110
        L 116 110 L 116 88 L 108 88 L 124 48 L 140 88 L 132 88 L 132 122
        L 152 122 L 152 104 L 146 104 L 162 64 L 178 104 L 172 104 L 172 182
        Z

        M 92 182 L 92 146 C 92 134, 108 134, 108 146 L 108 182 Z
        M 66 146 L 66 132 C 66 126, 76 126, 76 132 L 76 146 Z
        M 124 146 L 124 132 C 124 126, 134 126, 134 132 L 134 146 Z
      "/>
    </svg>`,
  },
  {
    id: 'spider_hero_web',
    name: 'Herói Aranha & Teia',
    subtitle: 'Estilo Homem-Aranha · Olhos & fio de teia',
    recommendedMode: 'silhouette_shadow',
    svg: `<svg viewBox="0 0 200 210" xmlns="http://www.w3.org/2000/svg">
      <!-- Web strand from top ceiling down to outstretched web-shooter arm -->
      <path fill="#111827" d="M 142 6 L 148 6 L 146 72 L 140 72 Z"/>
      <!-- Crouching Spider-Hero Silhouette with Iconic Angled Eyes Cutout -->
      <path fill="#111827" fill-rule="evenodd" d="
        M 86 52
        C 96 48, 106 50, 113 56
        C 120 62, 122 72, 118 82
        L 124 88
        L 139 68
        L 148 73
        L 130 100
        L 124 114
        L 138 134
        L 154 176
        L 140 182
        L 126 144
        L 112 134
        L 104 152
        L 116 188
        L 102 192
        L 88 152
        L 74 142
        L 62 178
        L 48 174
        L 62 130
        L 74 116
        L 60 112
        L 44 130
        L 34 122
        L 56 96
        L 76 92
        L 74 78
        C 72 65, 77 56, 86 52 Z

        M 82 67
        C 88 68, 93 72, 95 78
        C 90 79, 84 77, 81 73
        C 80 70, 81 68, 82 67 Z

        M 114 67
        C 115 68, 116 70, 115 73
        C 112 77, 106 79, 101 78
        C 103 72, 108 68, 114 67 Z
      "/>
      <!-- Upper Corner Web Accent -->
      <path fill="#111827" d="
        M 10 10 L 66 10 L 66 16 L 26 16 L 56 46 L 51 51 L 20 20 L 20 62 L 10 62 Z
      "/>
    </svg>`,
  },
  {
    id: 'spider_emblem_web',
    name: 'Emblema Aranha',
    subtitle: 'Aranha simétrica na teia radial',
    recommendedMode: 'silhouette_shadow',
    svg: `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
      <!-- Radial Web Rings & Spokes (clean evenodd web frame) -->
      <path fill="#111827" fill-rule="evenodd" d="
        M 100 10 L 164 36 L 190 100 L 164 164 L 100 190 L 36 164 L 10 100 L 36 36 Z
        M 100 18 L 42 42 L 18 100 L 42 158 L 100 182 L 158 158 L 182 100 L 158 42 Z
      "/>
      <path fill="#111827" fill-rule="evenodd" d="
        M 100 42 L 141 59 L 158 100 L 141 141 L 100 158 L 59 141 L 42 100 L 59 59 Z
        M 100 49 L 64 64 L 49 100 L 64 136 L 100 151 L 136 136 L 151 100 L 136 64 Z
      "/>
      <!-- Cross Web Spokes anchoring to frame -->
      <path fill="#111827" d="M 97 10 L 103 10 L 103 190 L 97 190 Z"/>
      <path fill="#111827" d="M 10 97 L 190 97 L 190 103 L 10 103 Z"/>
      <path fill="#111827" d="M 35 39 L 39 35 L 165 161 L 161 165 Z"/>
      <path fill="#111827" d="M 161 35 L 165 39 L 39 165 L 35 161 Z"/>
      <!-- Bold Center Spider Silhouette -->
      <path fill="#111827" d="
        M 100 66
        C 106 66, 110 72, 108 79
        L 116 74 L 128 50 L 134 54 L 122 80 L 112 87
        L 124 85 L 146 66 L 150 72 L 127 92 L 114 96
        L 128 102 L 150 124 L 145 130 L 124 109 L 113 106
        L 123 118 L 132 150 L 125 152 L 116 123 L 109 114
        C 112 124, 107 138, 100 144
        C 93 138, 88 124, 91 114
        L 84 123 L 75 152 L 68 150 L 77 118 L 87 106
        L 76 109 L 55 130 L 50 124 L 72 102 L 86 96
        L 73 92 L 50 72 L 54 66 L 76 85 L 88 87
        L 78 80 L 66 54 L 72 50 L 84 74 L 92 79
        C 90 72, 94 66, 100 66 Z
      "/>
    </svg>`,
  },
];
