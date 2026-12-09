// 測試用的假課表（test/web/fixtures/課表/自動匯入.js）：形狀和真的「課表/自動匯入.js」一樣，內容是假的。
// 三份課表，每份兩次訓練（週六「陪練」、週三「自主訓練」），週次 2026-11-23、11-30、12-07；動作的代號、數字和真的一樣，文字都換成「測試用」的。
// 真的課表是個人的，不放進 git（見 .gitignore）。測試時 test/web/lib/site.js 會把這個資料夾放在網頁旁邊。
window.PLAN_INBOX = [
  {
    "schema": "workout-plan/v1",
    "title": "測試課表：無器材",
    "weekOf": "2026-11-23",
    "notes": "測試用的課表說明（第 1 份）。",
    "exercises": [
      {
        "id": "neck-shoulder-circles",
        "name": "頸肩繞環",
        "bodyParts": [
          "頸部",
          "肩膀"
        ],
        "description": "測試用的動作說明：頸肩繞環。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "thoracic-rotation",
        "name": "胸椎旋轉開展",
        "bodyParts": [
          "上背"
        ],
        "description": "測試用的動作說明：胸椎旋轉開展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "hip-circles",
        "name": "扶椅髖關節畫圈",
        "bodyParts": [
          "髖部"
        ],
        "equipment": "穩固的椅子",
        "description": "測試用的動作說明：扶椅髖關節畫圈。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "marching-in-place",
        "name": "原地高抬腿踏步",
        "bodyParts": [
          "心肺",
          "髖部"
        ],
        "description": "測試用的動作說明：原地高抬腿踏步。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "ankle-pumps",
        "name": "腳踝幫浦",
        "bodyParts": [
          "小腿",
          "腳踝"
        ],
        "description": "測試用的動作說明：腳踝幫浦。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "chair-sit-to-stand",
        "name": "椅上坐站",
        "bodyParts": [
          "大腿前側",
          "臀部"
        ],
        "equipment": "穩固、沒有輪子的椅子",
        "description": "測試用的動作說明：椅上坐站。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "wall-push-up",
        "name": "推牆伏地挺身",
        "bodyParts": [
          "胸部",
          "肩膀",
          "手臂"
        ],
        "equipment": "牆壁（或穩固的桌緣）",
        "description": "測試用的動作說明：推牆伏地挺身。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "standing-hip-extension",
        "name": "扶椅單腳後抬腿",
        "bodyParts": [
          "臀部",
          "大腿後側"
        ],
        "equipment": "穩固的椅子",
        "description": "測試用的動作說明：扶椅單腳後抬腿。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "towel-row",
        "name": "毛巾俯身划船",
        "bodyParts": [
          "上背",
          "肩膀後側"
        ],
        "equipment": "毛巾",
        "description": "測試用的動作說明：毛巾俯身划船。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "standing-heel-raise",
        "name": "扶椅提踵",
        "bodyParts": [
          "小腿"
        ],
        "equipment": "穩固的椅子",
        "description": "測試用的動作說明：扶椅提踵。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-bird-dog",
        "name": "坐姿鳥狗式",
        "bodyParts": [
          "核心",
          "下背"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿鳥狗式。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-hamstring-stretch",
        "name": "坐姿腿後側伸展",
        "bodyParts": [
          "大腿後側"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿腿後側伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "chest-shoulder-stretch",
        "name": "扶牆擴胸伸展",
        "bodyParts": [
          "胸部",
          "肩膀"
        ],
        "equipment": "牆壁或門框",
        "description": "測試用的動作說明：扶牆擴胸伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "upper-back-stretch",
        "name": "上背伸展（抱樹式）",
        "bodyParts": [
          "上背"
        ],
        "description": "測試用的動作說明：上背伸展（抱樹式）。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "wall-calf-stretch",
        "name": "扶牆小腿伸展",
        "bodyParts": [
          "小腿"
        ],
        "equipment": "牆壁",
        "description": "測試用的動作說明：扶牆小腿伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      }
    ],
    "sessions": [
      {
        "title": "陪練",
        "day": "sat",
        "items": [
          {
            "exerciseId": "neck-shoulder-circles",
            "sets": 1,
            "reps": 5,
            "restSec": 0,
            "note": "測試備註 1。"
          },
          {
            "exerciseId": "thoracic-rotation",
            "sets": 1,
            "reps": 8,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 2。"
          },
          {
            "exerciseId": "hip-circles",
            "sets": 1,
            "reps": 8,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 3。"
          },
          {
            "exerciseId": "marching-in-place",
            "sets": 1,
            "durationSec": 120,
            "restSec": 0,
            "note": "測試備註 4。"
          },
          {
            "exerciseId": "ankle-pumps",
            "sets": 1,
            "reps": 15,
            "restSec": 0,
            "note": "測試備註 5。"
          },
          {
            "exerciseId": "chair-sit-to-stand",
            "sets": 3,
            "reps": 8,
            "restSec": 75,
            "note": "測試備註 6。"
          },
          {
            "exerciseId": "wall-push-up",
            "sets": 3,
            "reps": 10,
            "restSec": 75,
            "note": "測試備註 7。"
          },
          {
            "exerciseId": "standing-hip-extension",
            "sets": 2,
            "reps": 10,
            "perSide": true,
            "restSec": 75,
            "note": "測試備註 8。"
          },
          {
            "exerciseId": "towel-row",
            "sets": 3,
            "reps": 10,
            "restSec": 75,
            "note": "測試備註 9。"
          },
          {
            "exerciseId": "standing-heel-raise",
            "sets": 2,
            "reps": 12,
            "restSec": 75,
            "note": "測試備註 10。"
          },
          {
            "exerciseId": "seated-bird-dog",
            "sets": 2,
            "reps": 8,
            "perSide": true,
            "restSec": 75,
            "note": "測試備註 11。"
          },
          {
            "exerciseId": "seated-hamstring-stretch",
            "sets": 1,
            "durationSec": 25,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 12。"
          },
          {
            "exerciseId": "chest-shoulder-stretch",
            "sets": 1,
            "durationSec": 25,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 13。"
          },
          {
            "exerciseId": "upper-back-stretch",
            "sets": 1,
            "durationSec": 25,
            "restSec": 0,
            "note": "測試備註 14。"
          },
          {
            "exerciseId": "wall-calf-stretch",
            "sets": 1,
            "durationSec": 25,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 15。"
          }
        ]
      },
      {
        "title": "自主訓練",
        "day": "wed",
        "items": [
          {
            "exerciseId": "neck-shoulder-circles",
            "sets": 1,
            "reps": 5,
            "restSec": 0,
            "note": "測試備註 1。"
          },
          {
            "exerciseId": "thoracic-rotation",
            "sets": 1,
            "reps": 8,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 2。"
          },
          {
            "exerciseId": "hip-circles",
            "sets": 1,
            "reps": 8,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 3。"
          },
          {
            "exerciseId": "marching-in-place",
            "sets": 1,
            "durationSec": 120,
            "restSec": 0,
            "note": "測試備註 4。"
          },
          {
            "exerciseId": "ankle-pumps",
            "sets": 1,
            "reps": 15,
            "restSec": 0,
            "note": "測試備註 5。"
          },
          {
            "exerciseId": "chair-sit-to-stand",
            "sets": 3,
            "reps": 8,
            "restSec": 75,
            "note": "測試備註 6。"
          },
          {
            "exerciseId": "wall-push-up",
            "sets": 3,
            "reps": 10,
            "restSec": 75,
            "note": "測試備註 7。"
          },
          {
            "exerciseId": "standing-hip-extension",
            "sets": 2,
            "reps": 10,
            "perSide": true,
            "restSec": 75,
            "note": "測試備註 8。"
          },
          {
            "exerciseId": "towel-row",
            "sets": 3,
            "reps": 10,
            "restSec": 75,
            "note": "測試備註 9。"
          },
          {
            "exerciseId": "standing-heel-raise",
            "sets": 2,
            "reps": 12,
            "restSec": 75,
            "note": "測試備註 10。"
          },
          {
            "exerciseId": "seated-bird-dog",
            "sets": 2,
            "reps": 8,
            "perSide": true,
            "restSec": 75,
            "note": "測試備註 11。"
          },
          {
            "exerciseId": "seated-hamstring-stretch",
            "sets": 1,
            "durationSec": 25,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 12。"
          },
          {
            "exerciseId": "chest-shoulder-stretch",
            "sets": 1,
            "durationSec": 25,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 13。"
          },
          {
            "exerciseId": "upper-back-stretch",
            "sets": 1,
            "durationSec": 25,
            "restSec": 0,
            "note": "測試備註 14。"
          },
          {
            "exerciseId": "wall-calf-stretch",
            "sets": 1,
            "durationSec": 25,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 15。"
          }
        ]
      }
    ]
  },
  {
    "schema": "workout-plan/v1",
    "title": "測試課表：負重與彈力帶",
    "weekOf": "2026-11-30",
    "notes": "測試用的課表說明（第 2 份）。",
    "exercises": [
      {
        "id": "neck-shoulder-circles",
        "name": "頸肩繞環",
        "bodyParts": [
          "頸部",
          "肩膀"
        ],
        "description": "測試用的動作說明：頸肩繞環。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "thoracic-rotation",
        "name": "胸椎旋轉開展",
        "bodyParts": [
          "上背"
        ],
        "description": "測試用的動作說明：胸椎旋轉開展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "hip-circles",
        "name": "扶椅髖關節畫圈",
        "bodyParts": [
          "髖部"
        ],
        "equipment": "穩固的椅子",
        "description": "測試用的動作說明：扶椅髖關節畫圈。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "marching-in-place",
        "name": "原地高抬腿踏步",
        "bodyParts": [
          "心肺",
          "髖部"
        ],
        "description": "測試用的動作說明：原地高抬腿踏步。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-band-hip-abduction",
        "name": "坐姿彈力帶髖外展",
        "bodyParts": [
          "臀部外側"
        ],
        "equipment": "椅子、環狀彈力帶",
        "description": "測試用的動作說明：坐姿彈力帶髖外展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "chair-sit-to-stand",
        "name": "椅上坐站",
        "bodyParts": [
          "大腿前側",
          "臀部"
        ],
        "equipment": "穩固、沒有輪子的椅子",
        "description": "測試用的動作說明：椅上坐站。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "band-lateral-walk",
        "name": "彈力帶螃蟹側走",
        "bodyParts": [
          "臀部外側"
        ],
        "equipment": "環狀彈力帶",
        "description": "測試用的動作說明：彈力帶螃蟹側走。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "wall-push-up",
        "name": "推牆伏地挺身",
        "bodyParts": [
          "胸部",
          "肩膀",
          "手臂"
        ],
        "equipment": "牆壁（或穩固的桌緣）",
        "description": "測試用的動作說明：推牆伏地挺身。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-dumbbell-row",
        "name": "坐姿划船",
        "bodyParts": [
          "上背"
        ],
        "equipment": "椅子、水瓶或重物",
        "description": "測試用的動作說明：坐姿划船。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "farmers-walk",
        "name": "農夫走路",
        "bodyParts": [
          "握力",
          "肩膀",
          "核心"
        ],
        "equipment": "兩個一樣重的水瓶或提袋",
        "description": "測試用的動作說明：農夫走路。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-figure-4-stretch",
        "name": "坐姿 4 字臀部伸展",
        "bodyParts": [
          "臀部"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿 4 字臀部伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "seated-hamstring-stretch",
        "name": "坐姿腿後側伸展",
        "bodyParts": [
          "大腿後側"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿腿後側伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "chest-shoulder-stretch",
        "name": "扶牆擴胸伸展",
        "bodyParts": [
          "胸部",
          "肩膀"
        ],
        "equipment": "牆壁或門框",
        "description": "測試用的動作說明：扶牆擴胸伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "forearm-stretch",
        "name": "前臂伸展",
        "bodyParts": [
          "前臂",
          "手腕"
        ],
        "description": "測試用的動作說明：前臂伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      }
    ],
    "sessions": [
      {
        "title": "陪練",
        "day": "sat",
        "items": [
          {
            "exerciseId": "neck-shoulder-circles",
            "sets": 1,
            "reps": 5,
            "restSec": 0,
            "note": "測試備註 1。"
          },
          {
            "exerciseId": "thoracic-rotation",
            "sets": 1,
            "reps": 5,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 2。"
          },
          {
            "exerciseId": "hip-circles",
            "sets": 1,
            "reps": 6,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 3。"
          },
          {
            "exerciseId": "marching-in-place",
            "sets": 1,
            "durationSec": 90,
            "restSec": 0,
            "note": "測試備註 4。"
          },
          {
            "exerciseId": "seated-band-hip-abduction",
            "sets": 1,
            "reps": 12,
            "restSec": 0,
            "note": "測試備註 5。"
          },
          {
            "exerciseId": "chair-sit-to-stand",
            "sets": 3,
            "reps": 8,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 6。"
          },
          {
            "exerciseId": "band-lateral-walk",
            "sets": 3,
            "reps": 8,
            "perSide": true,
            "restSec": 60,
            "note": "測試備註 7。"
          },
          {
            "exerciseId": "wall-push-up",
            "sets": 2,
            "reps": 10,
            "restSec": 60,
            "note": "測試備註 8。"
          },
          {
            "exerciseId": "seated-dumbbell-row",
            "sets": 2,
            "reps": 10,
            "perSide": true,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 9。"
          },
          {
            "exerciseId": "farmers-walk",
            "sets": 3,
            "durationSec": 30,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 10。"
          },
          {
            "exerciseId": "seated-figure-4-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 11。"
          },
          {
            "exerciseId": "seated-hamstring-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 12。"
          },
          {
            "exerciseId": "chest-shoulder-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 13。"
          },
          {
            "exerciseId": "forearm-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 14。"
          }
        ]
      },
      {
        "title": "自主訓練",
        "day": "wed",
        "items": [
          {
            "exerciseId": "neck-shoulder-circles",
            "sets": 1,
            "reps": 5,
            "restSec": 0,
            "note": "測試備註 1。"
          },
          {
            "exerciseId": "thoracic-rotation",
            "sets": 1,
            "reps": 5,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 2。"
          },
          {
            "exerciseId": "hip-circles",
            "sets": 1,
            "reps": 6,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 3。"
          },
          {
            "exerciseId": "marching-in-place",
            "sets": 1,
            "durationSec": 90,
            "restSec": 0,
            "note": "測試備註 4。"
          },
          {
            "exerciseId": "seated-band-hip-abduction",
            "sets": 1,
            "reps": 12,
            "restSec": 0,
            "note": "測試備註 5。"
          },
          {
            "exerciseId": "chair-sit-to-stand",
            "sets": 3,
            "reps": 8,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 6。"
          },
          {
            "exerciseId": "band-lateral-walk",
            "sets": 3,
            "reps": 8,
            "perSide": true,
            "restSec": 60,
            "note": "測試備註 7。"
          },
          {
            "exerciseId": "wall-push-up",
            "sets": 2,
            "reps": 10,
            "restSec": 60,
            "note": "測試備註 8。"
          },
          {
            "exerciseId": "seated-dumbbell-row",
            "sets": 2,
            "reps": 10,
            "perSide": true,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 9。"
          },
          {
            "exerciseId": "farmers-walk",
            "sets": 3,
            "durationSec": 30,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 10。"
          },
          {
            "exerciseId": "seated-figure-4-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 11。"
          },
          {
            "exerciseId": "seated-hamstring-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 12。"
          },
          {
            "exerciseId": "chest-shoulder-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 13。"
          },
          {
            "exerciseId": "forearm-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 14。"
          }
        ]
      }
    ]
  },
  {
    "schema": "workout-plan/v1",
    "title": "測試課表：本週三個新動作",
    "weekOf": "2026-12-07",
    "notes": "測試用的課表說明（第 3 份）。",
    "exercises": [
      {
        "id": "seated-rotation-shoulder-circles",
        "name": "坐姿轉體加繞肩",
        "bodyParts": [
          "上背",
          "肩膀"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿轉體加繞肩。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "marching-in-place",
        "name": "原地高抬腿踏步",
        "bodyParts": [
          "心肺",
          "髖部"
        ],
        "description": "測試用的動作說明：原地高抬腿踏步。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "chair-sit-to-stand",
        "name": "椅上坐站",
        "bodyParts": [
          "大腿前側",
          "臀部"
        ],
        "equipment": "穩固、沒有輪子的椅子",
        "description": "測試用的動作說明：椅上坐站。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "band-lateral-walk",
        "name": "彈力帶螃蟹側走",
        "bodyParts": [
          "臀部外側"
        ],
        "equipment": "環狀彈力帶",
        "description": "測試用的動作說明：彈力帶螃蟹側走。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "chair-split-squat",
        "name": "扶椅分腿蹲",
        "bodyParts": [
          "大腿前側",
          "臀部",
          "平衡"
        ],
        "equipment": "穩固的椅子",
        "description": "測試用的動作說明：扶椅分腿蹲。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-dumbbell-row",
        "name": "坐姿划船",
        "bodyParts": [
          "上背"
        ],
        "equipment": "椅子、水瓶或重物",
        "description": "測試用的動作說明：坐姿划船。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-one-arm-press",
        "name": "坐姿單手肩上推舉",
        "bodyParts": [
          "肩膀",
          "手臂"
        ],
        "equipment": "椅子、水瓶或重物",
        "description": "測試用的動作說明：坐姿單手肩上推舉。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "suitcase-carry",
        "name": "單邊農夫走路",
        "bodyParts": [
          "握力",
          "核心"
        ],
        "equipment": "一個水瓶或提袋",
        "description": "測試用的動作說明：單邊農夫走路。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-figure-4-stretch",
        "name": "坐姿 4 字臀部伸展",
        "bodyParts": [
          "臀部"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿 4 字臀部伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "seated-hamstring-stretch",
        "name": "坐姿腿後側伸展",
        "bodyParts": [
          "大腿後側"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿腿後側伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2",
          "測試提示 3"
        ]
      },
      {
        "id": "seated-chest-opener",
        "name": "坐姿背後交握擴胸",
        "bodyParts": [
          "胸部",
          "肩膀"
        ],
        "equipment": "椅子",
        "description": "測試用的動作說明：坐姿背後交握擴胸。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      },
      {
        "id": "forearm-stretch",
        "name": "前臂伸展",
        "bodyParts": [
          "前臂",
          "手腕"
        ],
        "description": "測試用的動作說明：前臂伸展。",
        "cues": [
          "測試提示 1",
          "測試提示 2"
        ]
      }
    ],
    "sessions": [
      {
        "title": "陪練",
        "day": "sat",
        "items": [
          {
            "exerciseId": "seated-rotation-shoulder-circles",
            "sets": 1,
            "reps": 6,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 1。"
          },
          {
            "exerciseId": "marching-in-place",
            "sets": 1,
            "durationSec": 90,
            "restSec": 0,
            "note": "測試備註 2。"
          },
          {
            "exerciseId": "chair-sit-to-stand",
            "sets": 3,
            "reps": 8,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 3。"
          },
          {
            "exerciseId": "band-lateral-walk",
            "sets": 3,
            "reps": 8,
            "perSide": true,
            "restSec": 60,
            "note": "測試備註 4。"
          },
          {
            "exerciseId": "chair-split-squat",
            "sets": 2,
            "reps": 8,
            "perSide": true,
            "restSec": 60,
            "note": "測試備註 5。"
          },
          {
            "exerciseId": "seated-dumbbell-row",
            "sets": 3,
            "reps": 10,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 6。"
          },
          {
            "exerciseId": "seated-one-arm-press",
            "sets": 2,
            "reps": 8,
            "perSide": true,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 7。"
          },
          {
            "exerciseId": "suitcase-carry",
            "sets": 3,
            "durationSec": 20,
            "perSide": true,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 8。"
          },
          {
            "exerciseId": "seated-figure-4-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 9。"
          },
          {
            "exerciseId": "seated-hamstring-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 10。"
          },
          {
            "exerciseId": "seated-chest-opener",
            "sets": 1,
            "durationSec": 20,
            "restSec": 0,
            "note": "測試備註 11。"
          },
          {
            "exerciseId": "forearm-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 12。"
          }
        ]
      },
      {
        "title": "自主訓練",
        "day": "wed",
        "items": [
          {
            "exerciseId": "seated-rotation-shoulder-circles",
            "sets": 1,
            "reps": 6,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 1。"
          },
          {
            "exerciseId": "marching-in-place",
            "sets": 1,
            "durationSec": 90,
            "restSec": 0,
            "note": "測試備註 2。"
          },
          {
            "exerciseId": "chair-sit-to-stand",
            "sets": 3,
            "reps": 8,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 3。"
          },
          {
            "exerciseId": "band-lateral-walk",
            "sets": 3,
            "reps": 8,
            "perSide": true,
            "restSec": 60,
            "note": "測試備註 4。"
          },
          {
            "exerciseId": "chair-split-squat",
            "sets": 2,
            "reps": 8,
            "perSide": true,
            "restSec": 60,
            "note": "測試備註 5。"
          },
          {
            "exerciseId": "seated-dumbbell-row",
            "sets": 3,
            "reps": 10,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 6。"
          },
          {
            "exerciseId": "seated-one-arm-press",
            "sets": 2,
            "reps": 8,
            "perSide": true,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 7。"
          },
          {
            "exerciseId": "suitcase-carry",
            "sets": 3,
            "durationSec": 20,
            "perSide": true,
            "weightKg": 5,
            "restSec": 60,
            "note": "測試備註 8。"
          },
          {
            "exerciseId": "seated-figure-4-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 9。"
          },
          {
            "exerciseId": "seated-hamstring-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 10。"
          },
          {
            "exerciseId": "seated-chest-opener",
            "sets": 1,
            "durationSec": 20,
            "restSec": 0,
            "note": "測試備註 11。"
          },
          {
            "exerciseId": "forearm-stretch",
            "sets": 1,
            "durationSec": 20,
            "perSide": true,
            "restSec": 0,
            "note": "測試備註 12。"
          }
        ]
      }
    ]
  }
];

// 做過的紀錄：title、weekOf 要和上面那份課表一樣；session 是哪一次訓練的名稱；date 是做的日期（假的）。
window.DONE_INBOX = [
  {"title": "測試課表：無器材", "weekOf": "2026-11-23", "session": "陪練", "date": "2026-11-15"},
  {"title": "測試課表：負重與彈力帶", "weekOf": "2026-11-30", "session": "陪練", "date": "2026-11-22"},
  {"title": "測試課表：負重與彈力帶", "weekOf": "2026-11-30", "session": "陪練", "date": "2026-11-27"},
  {"title": "測試課表：本週三個新動作", "weekOf": "2026-12-07", "session": "陪練", "date": "2026-12-06"}
];
