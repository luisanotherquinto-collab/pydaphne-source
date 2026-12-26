/* Cintas de las consolas VHS: colección "Computers on Tape" de archive.org y la lista "Vhs console collective" de Luis.
   ia: [elemento, archivo, MB, segundos] · yt: id de YouTube */
const CINTAS = {
  vc: [
    { id: 'rb', t: 'Road Blaster', ia: ['VideoChallengerRoadBlasterTakaraDataEast', 'Video Challenger - Road Blaster - Takara - Data East.mp4', 24, 460], yt: 'zoG5U-eSmeA', ytOK: 1 },
    { id: 'sky', t: 'Sky Wars', ia: ['VideoChallengerSkyWarsJapan', 'Video Challenger Sky Wars (Japan).mp4', 83, 525] },
    { id: 'ts', t: 'Thunder Storm', ia: ['VideoChallengerThunderStormJapan', 'Video Challenger Thunder Storm (Japan).mp4', 200, 787] },
    { id: 'sp', t: 'Space Challenge', ia: ['VideoChallengerSpaceChallengeJapan', 'Video Challenger Space Challenge (Japan).mp4', 186, 699], yt: 'BMiSxNpY6CU' },
    { id: 'sp2', t: 'Space Challenge, parte 2', yt: '4T3fS7KzEMY' },
    { id: 'g1', t: 'Godzilla Challenge One', ia: ['VideoChallengerGodzillaChallengeOneJapan', 'Video Challenger Godzilla Challenge One (Japan).mp4', 121, 713] },
    { id: 'g2', t: 'Godzilla Challenge Two', ia: ['VideoChallengerGodzillaChallengeTwoJapan', 'Video Challenger Godzilla Challenge Two (Japan).mp4', 113, 771] },
    { id: 'ab', t: 'After Burner', yt: 'Xprx1qCdYRg' }
  ],
  am: [
    { id: 'aa', t: '.38 Ambush Alley', ia: ['38AmbushAlleyActionMaxFullVideo', '38 Ambush Alley (Action Max) _ Full Video.mp4', 151, 1056], yt: 'zpQTgPKqmA0', ytOK: 1 },
    { id: 'bt', t: 'Blue Thunder', ia: ['BLUETHUNDERActionMaxFullVideo', 'BLUE THUNDER (Action Max) _ Full Video.mp4', 219, 1098], yt: 'OGhkpN5wmaU' },
    { id: 'hs', t: 'Hydrosub: 2021', ia: ['HYDROSUB2021ActionMaxFullVideo', 'HYDROSUB 2021 (Action Max) _ Full Video.mp4', 219, 1079], yt: 'gDRsaUC6NEk' },
    { id: 'sf', t: 'Sonic Fury', ia: ['SONICFURYActionMaxFullVideo', 'SONIC FURY (Action Max) _ Full Video.mp4', 244, 1074] },
    { id: 'pg', t: 'The Rescue of Pops Ghostly', ia: ['THERESCUEOFPOPSGHOSTLYActionMaxFullVideo', 'THE RESCUE OF POPS GHOSTLY (Action Max) _ Full Video.mp4', 191, 1172], yt: '2-4ZsA8G4vc' }
  ],
  vb: [
    { id: 'mb', t: 'Muppet Babies: What Do You Want to Be When You Grow Up?', ia: ['vb-muppet-babies-what-do-you-want-to-be-when-you-grow-up', 'VB_Muppet_Babies_What_Do_You_Want_to_Be_When_You_Grow_Up.mp4', 265, 2658] },
    { id: 'bc', t: "The Big Comfy Couch: Let's Try Sharing", ia: ['vb-big-comfy-couch-lets-try-sharing', 'VB_Big_Comfy_Couch_Lets_Try_Sharing.mp4', 275, 2726] },
    { id: 'cc', t: 'Once Upon a Tree: Carrot Caper', ia: ['VBOnceUponATreeCarrotCaper', 'VB_Once_Upon_A_Tree_Carrot_Caper.mp4', 639, 2398] },
    { id: 'di', t: 'Once Upon a Tree: What If the Dinosaurs Came Back', ia: ['VBOnceUponATreeWhatIfTheDinosaursCameBack', 'VB_Once_Upon_A_Tree_What_If_The_Dinosaurs_Came_Back.mp4', 647, 2494] },
    { id: 'pa', t: "Once Upon a Tree: Can't Wait to Paint", ia: ['VBOnceUponATreeCantWaitToPaint', "VB_Once_Upon_A_Tree_Can't_Wait_To_Paint.mp4", 717, 2494] }
  ],
  vd: [
    { id: 'cc', t: 'California Chase', ia: ['SegaVideoDriverCaliforniaChaseVHS', 'Sega Video Driver California Chase VHS.mp4', 42, 460], yt: 'UeRRp8aMLsw', ytOK: 1, car: 0 },
    { id: 'pp', t: 'Police Pursuit', ia: ['SegaVideoDriverPolicePursuitVHS', 'Sega Video Driver Police Pursuit VHS.mp4', 47, 633], yt: 'RLC9J6_uAhA', ytOK: 1, car: 3 },
    { id: 'rr', t: 'Road Racer', ia: ['SegaVideoDriverRoadRacerVHS', 'Sega Video Driver Road Racer VHS.mp4', 39, 509], yt: 'Nv5StKISd4g', ytOK: 1, car: 2 }
  ],
  tb: [
    { id: 'mario', g: 'Terebikko', t: 'Mario to Yoshi no Bouken Land', ia: ['MarioToYoshiNoBoukenLandTelebikkoVHSRestoration', '[VHS修復更新] マリオとヨッシーの冒険ランド _ (2018 UPDATE) Mario to Yoshi no Bouken Land VHS Restoration.mp4', 160, 1671], yt: 'wWj63t4lFlc', ytOK: 1 },
    { id: 'dbz', g: 'Terebikko', t: 'Dragon Ball Z: Atsumare! Goku World', ia: ['DragonBallZAtsumareGokuWorldForTerebikkoJapanese', "Dragon Ball Z Atsumare! Goku World' for Terebikko (Japanese).mp4", 82, 1587] },
    { id: 'moon', g: 'Terebikko', t: 'Kotaete Moon Call (Sailor Moon)', ia: ['TelebikkoAnswerMoonCall', '[てれびっこ]  こたえてムーンコール - [Telebikko] Answer Moon Call.mp4', 103, 1647] },
    { id: 'oba', g: 'Terebikko', t: 'Oba-Q Channel', ia: ['QObaQChannel', '【てれびっこ】 オバQチャンネル _ Oba Q Channel.mp4', 208, 1685] },
    { id: 'kitty', g: 'Terebikko', t: 'Hello Kitty Fun Food', ia: ['BandaiTerebikkoHelloKittyFunFood', 'Bandai Terebikko Hello Kitty Fun Food.mp4', 279, 1514] },
    { id: 'nori', g: 'Terebikko', t: 'Norimono Iroiro Daibouken (vehículos)', ia: ['NorimonoIroiroDaiboukenCarriersVariousAdventures', '[てれびっこ]  のりもの いろいろ大冒険 _ Norimono Iroiro Daibouken Carriers Various Adventures.mp4', 373, 1793] },
    { id: 'pan', g: 'Terebikko', t: '¿Qué es una panadería?', ia: ['WhatIsABakery', '[てれびっこ]  パン屋さんてどんなと- What is a Bakery.mp4', 328, 1854] },
    { id: 'kana', g: 'Terebikko', t: 'Wakaru kana N.º 4 (kana, 4 años)', ia: ['No.44UnderstandNo.4FunWithkanaCharactersForFourYearOldsSecondVolume', '[てれびっこ] わかるかな No.4 文字あそび 4歳 下巻Understand No. 4 - Fun with [kana] characters for four-year-olds, second volume.mp4', 258, 1226] },
    { id: 'th', g: "See 'N Say", t: 'Treasure Hunt', ia: ['SeeNSayTreasureHunt', 'See N Say Treasure Hunt (720p).mp4', 353, 1732] },
    { id: 'an', g: "See 'N Say", t: 'The World of Animals', ia: ['SeeNSayVideoPhoneTheWorldOfAnimals1989', "See 'N Say Video Phone The World of Animals (1989).mp4", 86, 1839] },
    { id: 'mg', g: "See 'N Say", t: 'Trouble in Mother Goose Land', ia: ['seensaytroubleinmothergooseland', 'See N Say Trouble in Mothergoose Land.mp4', 327, 1808] },
    { id: 'su', g: "See 'N Say", t: 'Sing-Along Surprise Party', ia: ['SeeNSaySingAlongSurpriseParty720p', 'See N Say Sing Along Surprise Party (720p).mp4', 283, 1749] },
    { id: 'me', g: 'VideoSmarts', t: 'All About Me', ia: ['VideosmartsAllAboutMe', 'Videosmarts All About Me.mp4', 92, 1663], yt: 'oCbtHBswMiw' },
    { id: 'az', g: 'VideoSmarts', t: 'Letters A to Z', ia: ['VideosmartsLettersAToZ', 'Videosmarts Letters A to Z.mp4', 106, 1578] },
    { id: 'ul', g: 'VideoSmarts', t: 'Upper & Lower Case Letters', ia: ['VideosmartsUpperLowerCaseLetters', 'Videosmarts Upper & Lower Case Letters.mp4', 457, 2057] },
    { id: 'ls', g: 'VideoSmarts', t: 'Letter Sounds', ia: ['VideosmartsLetterSounds', 'Videosmarts Letter Sounds.mp4', 94, 1793] },
    { id: 'vs', g: 'VideoSmarts', t: 'Vowel Sounds', ia: ['VideosmartsVowelSounds', 'Videosmarts Vowel Sounds.mp4', 126, 2526] },
    { id: 'lb', g: 'VideoSmarts', t: 'Letter Blends', ia: ['VideosmartsLetterBlends', 'Videosmarts Letter Blends.mp4', 120, 2319] },
    { id: 'lq', g: 'VideoSmarts', t: 'Letter Quiz', ia: ['videosmartsletterquiz', 'VideoSmarts Letter Quiz.mp4', 121, 2242] },
    { id: 'n5', g: 'VideoSmarts', t: 'Numbers 1–5 and Comparison', ia: ['VideoSmartsNumbers15AndComparison', 'VideoSmarts - Numbers 1_5 and Comparison.mp4', 70, 1664] },
    { id: 'n20', g: 'VideoSmarts', t: 'Numbers 1–20, Comparisons', ia: ['VideosmartsNumbers120Comparisons', 'Videosmarts Numbers 1-20 _ Comparisons.mp4', 70, 1584] },
    { id: 'ar', g: 'VideoSmarts', t: 'Arithmetic Signs and Addition', ia: ['VideosmartsArithmeticSignsAndAdditionOfSingleDigitNumerals', 'Videosmarts - Arithmetic Signs and Addition of Single Digit Numerals.mp4', 109, 1955] },
    { id: 'co', g: 'VideoSmarts', t: 'Colors and Shapes', ia: ['VideosmartsColorsAndShapes', 'Videosmarts Colors and Shapes.mp4', 77, 1580] },
    { id: 'nu', g: 'VideoSmarts', t: 'Nutrition, Health, and Safety', ia: ['VideosmartsNutritionHealthAndSafety', 'Videosmarts Nutrition, Health, and Safety.mp4', 86, 1631] },
    { id: 'cs1', g: 'ComputerSmarts', t: 'ComputerSmarts 1 (introducción)', ia: ['ComputerSmarts1', 'ComputerSmarts 1.mp4', 595, 2975] },
    { id: 'cs2', g: 'ComputerSmarts', t: 'Word Mystery 2: The Plot of the Possessive Pronoun', ia: ['ComputerSmartsWordMystery2ThePlotOfThePossessivePronoun', 'ComputerSmarts Word Mystery 2 - The Plot of the Possessive Pronoun.mp4', 192, 3018] },
    { id: 'cs3', g: 'ComputerSmarts', t: 'Word Mystery 3: The Caper of the Compounding Characters', ia: ['ComputerSmartsWordMystery3TheCaperOfTheCompoundingCharacters', 'ComputerSmarts Word Mystery 3 - The Caper of the Compounding Characters.mp4', 641, 2772] },
    { id: 'cs4', g: 'ComputerSmarts', t: 'Word Mystery 4: The Victory of Victor Verb', ia: ['ComputerSmartsWordMystery4TheVictoryOfVictorVerb', 'ComputerSmarts Word Mystery 4 - The Victory of Victor Verb.mp4', 189, 2660] }
  ],
  tt: [
    { id: 'st', g: 'Cintas de Estados Unidos', t: 'Stanley the Ugly Duckling', ia: ['TVTeddyStanleyTheUglyDuckling', 'Stanley the Ugly Duckling.ia.mp4', 1331, 2103] },
    { id: 'bt', g: 'Cintas de Estados Unidos', t: 'The Berenstain Bears: Not-So-Buried Treasure', ia: ['TVTeddyNotSoBuriedTreasure', 'Not-So-Buried Treasure.ia.mp4', 1036, 1776] },
    { id: 'yd', g: 'Cintas de Estados Unidos', t: 'Yankee Doodle Cricket', ia: ['TVTeddyYankeeDoodleCricket', 'TV Teddy - Yankee Doodle Cricket.ia.mp4', 1345, 2047] },
    { id: 'bc', g: 'Copias a las que les falta medio sonido del oso (voz áspera)', t: 'The Berenstain Bears in the Giant Bat Cave', ia: ['tv-teddy-bat-cave-1', 'Tv Teddy Bat Cave-1.mp4', 183, 1845] },
    { id: 'fv', g: 'Copias a las que les falta medio sonido del oso (voz áspera)', t: 'Stanley the Ugly Duckling (copia ligera)', ia: ['tv-teddy-stanley-the-ugly-duckling-full-vhs', 'TV Teddy Stanley the Ugly Duckling Full VHS.ia.mp4', 266, 2072] }
  ]
};
