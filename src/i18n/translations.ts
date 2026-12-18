import type { Language } from '../types/weather';

export interface Translations {
  brandTagline: string;
  modes: { minutecast: string; daycast: string; weekcast: string; monthcast: string };
  modesSimple: { minutecast: string; daycast: string; weekcast: string; monthcast: string };
  steps: { d14: string; h72: string; h24: string };
  actions: {
    simpleOn: string;
    simpleOff: string;
    runEngine: string;
    running: string;
    jsonCache: string;
    diagnostics: string;
    alertsPwa: string;
    fieldGuide: string;
    installApp: string;
    installIos: string;
    refreshFeeds: string;
    refreshing: string;
    fullscreen: string;
    close: string;
    play: string;
    pause: string;
    syncStatus: string;
  };
  status: {
    livePc: string;
    kvCache: string;
    offlinePreview: string;
    connecting: string;
    standalone: string;
    liveAnms: string;
    cachedLive: string;
    smokeTest: string;
  };
  hero: {
    high: string;
    low: string;
    wetBulb: string;
    snowLineTemp: string;
    snowProb: string;
    freezingLevel: string;
    snowAbove: string;
    updated: string;
    projectedSnow: string;
    expectedSnow: string;
    q85Upside: string;
    highEndMax: string;
    probAndAlert: string;
    chanceOfSnow: string;
    cressmanNudge: string;
    localTempAdj: string;
    stationsAssimilated: string;
    adjustedUsing: string;
    snowpackDepth: string;
    snowLeftOnGround: string;
    afterMelting: string;
    demRollout: string;
    heavySnowWarning: string;
    winterSnowAlert: string;
    lightSnowExpected: string;
    snowAdvisoryLight: string;
    noSnowExpected: string;
    noSnowAlert: string;
    monthOutlook: string;
    pctNormal: string;
  };
  scene3d: {
    kicker: string;
    title: string;
    layerPrecip: string;
    layerSnow: string;
    layerElev: string;
    roads: string;
    labels: string;
    treesWildlife: string;
    zoomOverview: string;
    zoomStarchiojd: string;
    zoomBucegi: string;
    zoomBrasov: string;
    zoomSinaia: string;
    lodMacro: string;
    lodMid: string;
    lodClose: string;
    starchiojdCatBadge: string;
    hoverPrompt: string;
    legendTerrain: string;
    legendSnow: string;
    legendRain: string;
    legendRoads: string;
    legendSettlements: string;
    detailGen: string;
    detailPrev: string;
    detailNext: string;
    detailClear: string;
  };
  reports: {
    kicker: string;
    kickerSimple: string;
    title: string;
    titleSimple: string;
    note: string;
    diagnostic: string;
  };
  charts: {
    allDays: string;
    today: string;
    day0: string;
    dayPlus: string;
    noMinuteCast: string;
    noDaily: string;
    noMonthCast: string;
    monthCompareTitle: string;
    airTemp: string;
    wetBulbLine: string;
    cumSnow: string;
    groundPack: string;
    liquidRain: string;
    dailySnow: string;
    weekCumSnow: string;
    melt: string;
    certainty: string;
    conf: string;
    now: string;
    flurries: string;
    trace: string;
  };
  telemetry: {
    kicker: string;
    kickerSimple: string;
    title: string;
    titleSimple: string;
  };
  feeds: {
    kicker: string;
    kickerSimple: string;
    title: string;
    titleSimple: string;
    colModel: string;
    colModelSimple: string;
    colTemp: string;
    colTempSimple: string;
    colTw: string;
    colTwSimple: string;
    colPrcp: string;
    colPrcpSimple: string;
    colSnow: string;
    colPhase: string;
    colPhaseSimple: string;
    colWind: string;
    colWindSimple: string;
    nearestStation: string;
    anmStation: string;
    historicalAvg: string;
    era5Baseline: string;
    carpathianAi: string;
    snow5Moe: string;
    snowPhase: string;
    mixedPhase: string;
    rainPhase: string;
    historicalTag: string;
  };
  push: {
    title: string;
    subtitle: string;
    enableBtn: string;
    disableBtn: string;
    testBtn: string;
    savePrefs: string;
    savedToast: string;
    statusSupported: string;
    statusDenied: string;
    statusUnsupported: string;
    iosGuideTitle: string;
    iosGuideBody: string;
    monitoredTowns: string;
    heavySnowTrigger: string;
    rainOnSnowTrigger: string;
    valleyFrostTrigger: string;
    newRunTrigger: string;
    quietHours: string;
    pwaInstallTitle: string;
    pwaInstalled: string;
  };
  easterEggs: {
    catTitle: string;
    catBody: string;
    chaletOnTitle: string;
    chaletOnBody: string;
    chaletOffTitle: string;
    chaletOffBody: string;
    omuTitle: string;
    baroTitle: string;
    baroQuote: string;
    journalOnTitle: string;
    journalOnBody: string;
    journalOffTitle: string;
    journalOffBody: string;
  };
}

export const I18N: Record<Language, Translations> = {
  en: {
    brandTagline: 'Prahova & Brașov Alpine Observatory',
    modes: { minutecast: 'MinuteCast', daycast: 'DayCast', weekcast: 'WeekCast', monthcast: 'MonthCast' },
    modesSimple: { minutecast: 'Hourly', daycast: 'Daily', weekcast: '7-Day Week', monthcast: 'Monthly' },
    steps: { d14: 'Days 0–14 (336h)', h72: '72h', h24: '24h' },
    actions: {
      simpleOn: 'Simple Mode: ON',
      simpleOff: 'Simple Forecast',
      runEngine: 'Run Engine',
      running: 'Running',
      jsonCache: 'JSON Cache',
      diagnostics: 'Diagnostics',
      alertsPwa: 'Alerts & PWA',
      fieldGuide: 'Field Guide',
      installApp: 'Install App',
      installIos: 'Install on iOS',
      refreshFeeds: 'Refresh Feeds',
      refreshing: 'Refreshing…',
      fullscreen: 'Fullscreen 3D',
      close: 'Close',
      play: 'Play',
      pause: 'Pause',
      syncStatus: 'Sync Status',
    },
    status: {
      livePc: 'LIVE PC',
      kvCache: 'KV CACHE (PC Offline)',
      offlinePreview: 'Offline Preview',
      connecting: 'Connecting…',
      standalone: 'Offline Preview',
      liveAnms: 'Live ANM + NWP',
      cachedLive: 'KV Cache · Live ANM + NWP',
      smokeTest: 'Smoke Test',
    },
    hero: {
      high: 'H',
      low: 'L',
      wetBulb: 'Wet-Bulb Tw',
      snowLineTemp: 'Snow-Line Temp',
      snowProb: 'Snow Prob',
      freezingLevel: 'Freezing Level',
      snowAbove: 'Snow Above',
      updated: 'Updated',
      projectedSnow: 'Projected Snowfall',
      expectedSnow: 'Expected Snow',
      q85Upside: 'Q85 upside',
      highEndMax: 'High-end max',
      probAndAlert: 'Snow Probability & Alert',
      chanceOfSnow: 'Chance of Snow',
      cressmanNudge: '3D Cressman Cold-Pool',
      localTempAdj: 'Local Temp Adjustment',
      stationsAssimilated: 'Stations assimilated',
      adjustedUsing: 'Adjusted using live stations',
      snowpackDepth: 'Snowpack Depth (EOD)',
      snowLeftOnGround: 'Snow Left on Ground',
      afterMelting: 'After melting & settling',
      demRollout: '1 km DEM physical rollout',
      heavySnowWarning: 'Heavy Snow Warning',
      winterSnowAlert: 'Winter Snow Alert (Significant)',
      lightSnowExpected: 'Light Snow Expected',
      snowAdvisoryLight: 'Snowfall Advisory (Light)',
      noSnowExpected: 'No Snow Expected',
      noSnowAlert: 'No Snowfall Alert',
      monthOutlook: 'Snow Outlook',
      pctNormal: '% of 30-year normal',
    },
    scene3d: {
      kicker: '3D Carpathian Relief · Progressive LOD',
      title: '1 km DEM, Roads, Localized Weather & Landmarks',
      layerPrecip: 'Snow & Rain',
      layerSnow: 'Snowpack',
      layerElev: 'Terrain DEM',
      roads: 'Roads & Cars',
      labels: 'All Labels',
      treesWildlife: 'Forest & Wildlife',
      zoomOverview: 'Carpathians Overview',
      zoomStarchiojd: 'Zoom Starchiojd',
      zoomBucegi: 'Vf. Omu / Bucegi',
      zoomBrasov: 'Brașov Basin',
      zoomSinaia: 'Sinaia Gorge',
      lodMacro: 'Macro LOD (Regional Relief)',
      lodMid: 'Mid LOD (Roads, Cars & Settlements)',
      lodClose: 'Close LOD (Trees, Wildlife & Micro-Details)',
      starchiojdCatBadge: 'Starchiojd Secret: catloverfroggie spotted!',
      hoverPrompt: 'Drag to orbit · Scroll/pinch to zoom into valleys, roads & Starchiojd · Click landmarks or pins.',
      legendTerrain: 'Biome Relief',
      legendSnow: 'Snow (cm)',
      legendRain: 'Rain (mm)',
      legendRoads: 'DN / A3 + Traffic',
      legendSettlements: 'Settlement Dots',
      detailGen: 'Detail Gen',
      detailPrev: 'Prev',
      detailNext: 'Next',
      detailClear: 'Clear Cache',
    },
    reports: {
      kicker: 'Meteorological Bulletin & Edge-Case Radar',
      kickerSimple: 'Weather Summary & Key Alerts',
      title: 'Dynamic Report & Carpathian Anomaly Diagnostics',
      titleSimple: 'Plain-English Summary & Weather Warnings',
      note: 'Note',
      diagnostic: 'Diagnostic',
    },
    charts: {
      allDays: 'All',
      today: 'Today',
      day0: 'Day 0',
      dayPlus: 'Day +',
      noMinuteCast: 'No MinuteCast hourly data loaded.',
      noDaily: 'No daily forecast loaded.',
      noMonthCast: 'No MonthCast outlook available yet.',
      monthCompareTitle: 'All-37 Locations Monthly Snowfall vs. 1995–2022 ERA5 Normal',
      airTemp: 'Air Temp (°C)',
      wetBulbLine: 'Wet-Bulb Tw (°C) & Snow (cm/hr)',
      cumSnow: 'Cumul. Snow (cm)',
      groundPack: 'Snowpack Depth (cm)',
      liquidRain: 'Liquid Rain (mm/hr)',
      dailySnow: 'Daily Snow (cm)',
      weekCumSnow: 'Cumulative Weekly Snow (cm)',
      melt: 'Melt (cm)',
      certainty: 'Certainty',
      conf: 'Conf',
      now: 'Now',
      flurries: 'Flurry',
      trace: 'Trace',
    },
    telemetry: {
      kicker: 'Atmosphere & Thermodynamics',
      kickerSimple: 'Current Conditions',
      title: 'Live Microclimate & Physics Telemetry',
      titleSimple: 'Local Temperature, Wind & Moisture',
    },
    feeds: {
      kicker: 'Multi-Model Comparison · Next 24h & Baseline',
      kickerSimple: 'Comparing Weather Apps & Models',
      title: 'Multi-Feed Consensus & Divergence Inspector',
      titleSimple: 'What Different Weather Sources Say (Next 24h)',
      colModel: 'Feed / Model',
      colModelSimple: 'Weather Source',
      colTemp: '24h Temp (Min / Max)',
      colTempSimple: '24h Temp (Low / High)',
      colTw: 'Wet-Bulb Tw',
      colTwSimple: 'Snow-Line Temp',
      colPrcp: 'Precip 24h',
      colPrcpSimple: 'Total Moisture',
      colSnow: 'Snow / Depth',
      colPhase: 'Phase Verdict',
      colPhaseSimple: 'Rain or Snow?',
      colWind: 'Wind / Cloud / Pressure',
      colWindSimple: 'Wind / Clouds',
      nearestStation: 'Nearest Live Station',
      anmStation: 'ANM Live Station',
      historicalAvg: '30-Year Historical Avg',
      era5Baseline: 'ERA5 1995–2022 Baseline',
      carpathianAi: 'Snow5 Local AI Forecast',
      snow5Moe: 'SNOW5 MoE',
      snowPhase: 'Snow',
      mixedPhase: 'Mixed',
      rainPhase: 'Rain',
      historicalTag: 'Historical',
    },
    push: {
      title: 'Background Alerts & PWA',
      subtitle: 'Receive offline-ready updates & push notifications when the homelab pushes new Carpathian forecasts.',
      enableBtn: 'Enable Push Notifications',
      disableBtn: 'Unsubscribe Alerts',
      testBtn: 'Send Local Test Alert',
      savePrefs: 'Save Alert Preferences',
      savedToast: 'Alert preferences saved to KV & IndexedDB.',
      statusSupported: 'Push Supported',
      statusDenied: 'Notifications Blocked in Browser',
      statusUnsupported: 'Push Unavailable in This Context',
      iosGuideTitle: 'iOS Safari Background Alerts',
      iosGuideBody: 'On iPhone/iPad, tap Share → Add to Home Screen first. Background Web Push works once Snow5 is launched from your Home Screen.',
      monitoredTowns: 'Monitored Localities',
      heavySnowTrigger: 'Heavy Snow Warning threshold (cm / 24h)',
      rainOnSnowTrigger: 'Rain-on-Snow Melt Alert',
      valleyFrostTrigger: 'Severe Valley Inversion / Frost Drop Alert',
      newRunTrigger: 'Notify when new Homelab Run is ready',
      quietHours: 'Quiet Hours (Europe/Bucharest)',
      pwaInstallTitle: 'Offline App Installation',
      pwaInstalled: 'Installed as Standalone App',
    },
    easterEggs: {
      catTitle: 'Starchiojd Basin · catloverfroggie',
      catBody: 'Miau! You zoomed right into the sheltered Starchiojd cold-pool basin and found the resident tuxedo cat watching the frost settle.',
      chaletOnTitle: 'Refuge de Montagne · Nuit au Chalet',
      chaletOnBody: 'Hearth lit — warm alpine cabin glow and glowing embers now illuminate the Carpathian peaks.',
      chaletOffTitle: 'Alpine Atmosphere Restored',
      chaletOffBody: 'Returned to live meteorological theme.',
      omuTitle: 'Cabana Vf. Omu Meteorological Dispatch',
      baroTitle: 'Aneroid Barograph 1898 · Carpathians',
      baroQuote: '« Low barometer, cold valley wind, and fresh flakes over the ridge »',
      journalOnTitle: 'Carnet Alpin Mode Active',
      journalOnBody: 'Jurnal de Iarnă editorial edition — Prahova & Brașov.',
      journalOffTitle: 'Standard View',
      journalOffBody: 'Restored standard observatory header.',
    },
  },
  ro: {
    brandTagline: 'Observator Alpin Prahova & Brașov',
    modes: { minutecast: 'MinuteCast', daycast: 'DayCast', weekcast: 'WeekCast', monthcast: 'MonthCast' },
    modesSimple: { minutecast: 'Pe Ore', daycast: 'Pe Zile', weekcast: '7 Zile', monthcast: 'Lunar' },
    steps: { d14: 'Zilele 0–14 (336h)', h72: '72h', h24: '24h' },
    actions: {
      simpleOn: 'Mod Simplu: ACTIV',
      simpleOff: 'Prognoză Simplificată',
      runEngine: 'Rulează Motorul',
      running: 'Se calculează',
      jsonCache: 'Arhivă JSON',
      diagnostics: 'Diagnostic',
      alertsPwa: 'Alerte & PWA',
      fieldGuide: 'Ghid Meteo',
      installApp: 'Instalează Aplicația',
      installIos: 'Instalează pe iOS',
      refreshFeeds: 'Actualizează Sursele',
      refreshing: 'Se actualizează…',
      fullscreen: '3D Ecran Complet',
      close: 'Închide',
      play: 'Pornește',
      pause: 'Pauză',
      syncStatus: 'Sincronizare',
    },
    status: {
      livePc: 'PC LIVE',
      kvCache: 'CACHE KV (PC Offline)',
      offlinePreview: 'Previzualizare Offline',
      connecting: 'Se conectează…',
      standalone: 'Previzualizare Offline',
      liveAnms: 'ANM Live + Modele NWP',
      cachedLive: 'Cache KV · ANM Live + NWP',
      smokeTest: 'Test Offline',
    },
    hero: {
      high: 'Max',
      low: 'Min',
      wetBulb: 'Temp. Termometru Umed (Tw)',
      snowLineTemp: 'Temp. Limită Ninsoare',
      snowProb: 'Prob. Ninsoare',
      freezingLevel: 'Izoterma 0°C',
      snowAbove: 'Ninge peste',
      updated: 'Actualizat',
      projectedSnow: 'Ninsoare Estimată',
      expectedSnow: 'Zăpadă Nouă Estimată',
      q85Upside: 'Plafon Q85',
      highEndMax: 'Maxim posibil',
      probAndAlert: 'Probabilitate & Alertă Ninsoare',
      chanceOfSnow: 'Șansă de Ninsoare',
      cressmanNudge: 'Corecție Inversiune Cressman 3D',
      localTempAdj: 'Ajustare Termică Locală',
      stationsAssimilated: 'Stații ANM asimilate',
      adjustedUsing: 'Ajustat cu stații meteo live',
      snowpackDepth: 'Strat de Zăpadă (Final)',
      snowLeftOnGround: 'Strat de Zăpadă pe Sol',
      afterMelting: 'După tasare și topire',
      demRollout: 'Model fizic 1 km DEM',
      heavySnowWarning: 'Avertizare Ninsoare Abundentă',
      winterSnowAlert: 'Alertă de Ninsoare Semnificativă',
      lightSnowExpected: 'Ninsoare Slabă Posibilă',
      snowAdvisoryLight: 'Informare Ninsoare Slabă',
      noSnowExpected: 'Fără Ninsoare',
      noSnowAlert: 'Fără Alertă de Ninsoare',
      monthOutlook: 'Estimare Lunară Zăpadă',
      pctNormal: '% din media 1995–2022',
    },
    scene3d: {
      kicker: 'Relief Carpatin 3D · Detaliere Progresivă',
      title: 'DEM 1 km, Drumuri, Vreme Localizată & Repere',
      layerPrecip: 'Ninsoare & Ploaie',
      layerSnow: 'Strat Zăpadă',
      layerElev: 'Relief DEM',
      roads: 'Drumuri & Mașini',
      labels: 'Toate Etichetele',
      treesWildlife: 'Păduri & Faună',
      zoomOverview: 'Panoramă Carpați',
      zoomStarchiojd: 'Zoom Starchiojd',
      zoomBucegi: 'Vf. Omu / Bucegi',
      zoomBrasov: 'Depresiunea Brașov',
      zoomSinaia: 'Valea Prahovei',
      lodMacro: 'Nivel Macro (Relief Regional)',
      lodMid: 'Nivel Mediu (Drumuri, Trafic & Localități)',
      lodClose: 'Nivel Detaliat (Brazi, Faună & Micro-detalii)',
      starchiojdCatBadge: 'Secret Starchiojd: catloverfroggie găsit!',
      hoverPrompt: 'Trage pentru rotire · Scroll/ciupire pentru zoom pe văi, drumuri și Starchiojd · Click pe repere.',
      legendTerrain: 'Biom Relief',
      legendSnow: 'Ninsoare (cm)',
      legendRain: 'Ploaie (mm)',
      legendRoads: 'DN / A3 + Trafic',
      legendSettlements: 'Vetrele Satelor',
      detailGen: 'Gen. Detalii',
      detailPrev: 'Înapoi',
      detailNext: 'Următor',
      detailClear: 'Golește Cache',
    },
    reports: {
      kicker: 'Buletin Meteorologic & Radar Anomalii',
      kickerSimple: 'Rezumat Meteo & Avertizări',
      title: 'Raport Dinamic & Diagnostic Microclimat Carpatin',
      titleSimple: 'Prognoză pe Înțelesul Tuturor & Avertizări',
      note: 'Notă',
      diagnostic: 'Diagnostic',
    },
    charts: {
      allDays: 'Toate',
      today: 'Azi',
      day0: 'Ziua 0',
      dayPlus: 'Ziua +',
      noMinuteCast: 'Nu există date orare MinuteCast încărcate.',
      noDaily: 'Nu există prognoză zilnică încărcată.',
      noMonthCast: 'Estimarea lunară MonthCast nu este disponibilă.',
      monthCompareTitle: 'Comparație 37 Localități: Ninsoare Lunară vs. Normala ERA5 (1995–2022)',
      airTemp: 'Temperatură Aer (°C)',
      wetBulbLine: 'Termometru Umed Tw (°C) & Ninsoare (cm/h)',
      cumSnow: 'Ninsoare Cumulată (cm)',
      groundPack: 'Strat de Zăpadă pe Sol (cm)',
      liquidRain: 'Ploaie Lichidă (mm/h)',
      dailySnow: 'Ninsoare Zilnică (cm)',
      weekCumSnow: 'Ninsoare Cumulată Săptămânal (cm)',
      melt: 'Topire (cm)',
      certainty: 'Siguranță',
      conf: 'Încredere',
      now: 'Acum',
      flurries: 'Fulguială',
      trace: 'Urme',
    },
    telemetry: {
      kicker: 'Atmosferă & Termodinamică',
      kickerSimple: 'Condiții Curente',
      title: 'Telemetrie Microclimat & Fizica Stratului',
      titleSimple: 'Temperatură, Vânt & Umiditate Locală',
    },
    feeds: {
      kicker: 'Comparație Multi-Model · Următoarele 24h & Climatologie',
      kickerSimple: 'Ce Spun Diferitele Modele Meteo',
      title: 'Consens Multi-Sursă & Inspector de Divergență',
      titleSimple: 'Comparație între Sursele Meteo (Următoarele 24h)',
      colModel: 'Sursă / Model',
      colModelSimple: 'Sursă Meteo',
      colTemp: 'Temp. 24h (Min / Max)',
      colTempSimple: 'Temp. 24h (Min / Max)',
      colTw: 'Termometru Umed Tw',
      colTwSimple: 'Temp. Limită Ninsoare',
      colPrcp: 'Precipitații 24h',
      colPrcpSimple: 'Umezeală Totală',
      colSnow: 'Ninsoare / Strat',
      colPhase: 'Verdict Fază',
      colPhaseSimple: 'Ploaie sau Ninsoare?',
      colWind: 'Vânt / Nori / Presiune',
      colWindSimple: 'Vânt / Nori',
      nearestStation: 'Cea mai apropiată stație live',
      anmStation: 'Stație ANM Live',
      historicalAvg: 'Media Istorică 30 Ani',
      era5Baseline: 'Climatologie ERA5 1995–2022',
      carpathianAi: 'Prognoză Locală Snow5 AI',
      snow5Moe: 'SNOW5 MoE',
      snowPhase: 'Ninsoare',
      mixedPhase: 'Lapoviță / Mixt',
      rainPhase: 'Ploaie',
      historicalTag: 'Istoric',
    },
    push: {
      title: 'Alerte Push & Aplicație PWA',
      subtitle: 'Primește actualizări offline și notificări push imediat ce serverul din homelab publică un nou calcul.',
      enableBtn: 'Activează Notificările Push',
      disableBtn: 'Dezactivează Alertele',
      testBtn: 'Trimite Alertă de Test',
      savePrefs: 'Salvează Preferințele',
      savedToast: 'Preferințele de alertă au fost salvate în KV și IndexedDB.',
      statusSupported: 'Push Disponibil',
      statusDenied: 'Notificări Blocate în Browser',
      statusUnsupported: 'Push Indisponibil în Acest Context',
      iosGuideTitle: 'Alerte în Fundal pe iOS Safari',
      iosGuideBody: 'Pe iPhone/iPad, atingeți Partajare → Adaugă pe ecranul principal. Alertele Web Push funcționează după lansarea de pe ecranul principal.',
      monitoredTowns: 'Localități Monitorizate',
      heavySnowTrigger: 'Prag Avertizare Ninsoare Abundentă (cm / 24h)',
      rainOnSnowTrigger: 'Alertă Topire Rapidă (Ploaie peste Zăpadă)',
      valleyFrostTrigger: 'Alertă Inversiune Termică Severă / Ger pe Vale',
      newRunTrigger: 'Notifică la finalizarea unui nou calcul Homelab',
      quietHours: 'Ore de Liniște (Europe/Bucharest)',
      pwaInstallTitle: 'Instalare Offline pe Dispozitiv',
      pwaInstalled: 'Instalat ca Aplicație Independentă',
    },
    easterEggs: {
      catTitle: 'Bazinul Starchiojd · catloverfroggie',
      catBody: 'Miau! Ai dat zoom maxim în depresiunea adăpostită de la Starchiojd și ai găsit pisica alb-negru care urmărește bruma de dimineață.',
      chaletOnTitle: 'Refugiul Montan · Nuit au Chalet',
      chaletOnBody: 'Șemineu aprins — lumină caldă de cabană și scântei pe crestele Carpaților.',
      chaletOffTitle: 'Atmosferă Alpină Restaurată',
      chaletOffBody: 'Revenire la tema meteorologică în timp real.',
      omuTitle: 'Buletin Cabana Meteo Vf. Omu',
      baroTitle: 'Barograf Aneroid 1898 · Carpați',
      baroQuote: '« Barometru scăzut, vânt rece pe vale și fulgi proaspeți pe creste »',
      journalOnTitle: 'Mod Carnet Alpin Activat',
      journalOnBody: 'Ediția Jurnal de Iarnă — Prahova și Brașov.',
      journalOffTitle: 'Vizualizare Standard',
      journalOffBody: 'Antet standard restaurat.',
    },
  },
};

export function detectInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem('snow5_lang_v1');
    if (saved === 'en' || saved === 'ro') return saved;
    const nav = (navigator.language || '').toLowerCase();
    if (nav.startsWith('ro')) return 'ro';
  } catch {}
  return 'en';
}
