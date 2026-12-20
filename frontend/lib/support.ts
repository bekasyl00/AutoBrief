// Pure AI Support Assistant fallback (RU / KK / EN) for Mock mode & resilient offline UX.

export type SupportLang = "ru" | "kk" | "en";
export type SupportRole = "owner" | "expert";
export type SupportMessage = {
  role: "user" | "assistant";
  text: string;
};
export type SupportResponse = {
  reply: string;
  suggestions: string[];
};

export function starterSuggestions(lang: SupportLang, role: SupportRole): string[] {
  if (lang === "en") {
    return role === "expert"
      ? [
          "Can I attach photos or diagrams to my report?",
          "What does the driver see before paying?",
          "How does Zcash unlock work?",
          "Why is VIN hidden from experts?",
        ]
      : [
          "What does the mechanic actually see?",
          "How does Zcash payment unlock the report?",
          "How does VIN vehicle history work?",
          "What should I ask the repair shop first?",
        ];
  }
  if (lang === "kk") {
    return role === "expert"
      ? [
          "Қорытындыға фото немесе сызба тіркей аламын ба?",
          "Төлемге дейін жүргізуші не көреді?",
          "Zcash төлемі қалай ашылады?",
          "Неліктен VIN сарапшыдан жасырылады?",
        ]
      : [
          "Механик нақты нені көреді?",
          "Zcash төлемі есепті қалай ашады?",
          "VIN бойынша көлік тарихы қалай жұмыс істейді?",
          "СТО-дан ең алдымен нені сұрау керек?",
        ];
  }
  return role === "expert"
    ? [
        "Как прикрепить фото или схему к заключению?",
        "Что водитель видит до оплаты?",
        "Как работает разблокировка через Zcash?",
        "Почему от эксперта скрыты VIN и суммы выплат?",
      ]
    : [
        "Что именно увидит механик?",
        "Как работает оплата через Zcash?",
        "Как работает история авто по VIN?",
        "Что спросить у СТО перед дорогим ремонтом?",
      ];
}

export function localSupportReply(
  message: string,
  lang: SupportLang,
  role: SupportRole,
): SupportResponse {
  const q = message.trim().toLowerCase();
  if (lang === "en") {
    if (/(zcash|zec|pay|wallet|zatoshi|unlock)/.test(q)) {
      return {
        reply:
          "AutoBrief unlocks the full mechanic conclusion and attached photos automatically once the Zcash invoice reaches CONFIRMED. Before paying you always see the short preview and fixed price in ZEC. Send the exact amount in one transfer — partial transfers remain locked as UNDERPAID.",
        suggestions: ["What does the mechanic actually see?", "How does VIN vehicle history work?", "Can the mechanic attach photos?"],
      };
    }
    if (/(privac|phone|secret|data|hide|plate|vin)/.test(q) && !/(history|encar|copart|accident|mileage)/.test(q)) {
      return {
        reply:
          "Privacy works on two layers: Privacy Check highlights phones, emails, VINs, and plates right in your browser before sending, and the server never exposes your original file, raw draft, or full VIN to the mechanic. Vehicle History is shared only if you opt in — without VIN or payout amounts.",
        suggestions: ["How does Zcash payment unlock the report?", "How does VIN vehicle history work?", "How does the 3D view work?"],
      };
    }
    if (/(history|encar|copart|accident|mileage|salvage)/.test(q)) {
      return {
        reply:
          "Vehicle History is optional in DRAFT cases: enter a 17-character VIN or upload a report (PDF/PNG/JPEG). AutoBrief highlights prior damage zones in violet on the 3D model and flags Repeat Repair, Prior Accident Zone, Salvage Title, and Mileage Mismatch.",
        suggestions: ["Will the mechanic see my VIN?", "What should I ask the repair shop first?", "How does Zcash payment unlock the report?"],
      };
    }
    if (/(photo|image|attach|diagram|pdf|file)/.test(q)) {
      return {
        reply:
          "Both drivers and mechanics can attach PNG, JPEG, or PDF files up to 5 MiB. Driver files stay private for AI estimate analysis. Mechanic photos or schematics stay locked behind the paywall until Zcash payment is CONFIRMED, then appear directly inside the unlocked report.",
        suggestions: ["How does Zcash payment unlock the report?", "What does the mechanic actually see?", "How does the 3D view work?"],
      };
    }
    if (/(3d|model|explode|hybrid|ev|electric|part)/.test(q)) {
      return {
        reply:
          "The 3D studio renders 99 collision-free assemblies across Sedan, Crossover, and Minivan in ICE, Hybrid, and EV powertrains. Type any symptom to explode the car and focus the camera on the matching or nearest part.",
        suggestions: ["What should I ask the repair shop first?", "How does VIN vehicle history work?", "How does Zcash payment unlock the report?"],
      };
    }
    return {
      reply:
        role === "expert"
          ? "In Expert mode you see only the driver's approved summary (and sanitized history if opted in). Write a short pre-payment preview, a numbered full conclusion, optionally attach a photo/diagram, and set your consultation price in ZEC."
          : "AutoBrief helps you get an independent second opinion before paying for repairs: attach or describe your estimate, inspect AI red flags and optional VIN history, approve the sanitized text, and unlock the full mechanic report + photos via Zcash.",
      suggestions: starterSuggestions("en", role).slice(0, 3),
    };
  }

  if (lang === "kk") {
    if (/(zcash|zec|төлем|әмиян|ашыл|затоши)/.test(q)) {
      return {
        reply:
          "AutoBrief-те толық қорытынды мен механиктің фотосы Zcash төлемі CONFIRMED мәртебесіне жеткенде автоматты түрде ашылады. Төлемге дейін қысқа превью мен нақты ZEC бағасы көрінеді. Соманы бір аударыммен дәл жіберіңіз.",
        suggestions: ["Механик нақты нені көреді?", "VIN бойынша көлік тарихы қалай жұмыс істейді?", "Механик фото тіркей ала ма?"],
      };
    }
    if (/(құпия|жеке|телефон|нөмір|жасыр)/.test(q)) {
      return {
        reply:
          "Құпиялылық екі деңгейде қорғалған: браузердегі Privacy Check телефон, email, VIN және мемнөмірді тауып жасырады, ал сервер механикке бастапқы файл мен толық VIN-ді бермейді.",
        suggestions: ["Zcash төлемі есепті қалай ашады?", "VIN бойынша көлік тарихы қалай жұмыс істейді?", "СТО-дан нені сұрау керек?"],
      };
    }
    if (/(тарих|vin|encar|copart|жүріс|апат|жжо)/.test(q)) {
      return {
        reply:
          "Көлік тарихы қалауыңызша қосылады: 17 таңбалы VIN енгізіңіз немесе дайын есеп (PDF/фото) жүктеңіз. ИИ бұрынғы соққы аймақтарын 3D-де күлгін түспен көрсетеді және қайта жөндеу не жүріс сәйкессіздігін анықтайды.",
        suggestions: ["Механик нақты нені көреді?", "Zcash төлемі есепті қалай ашады?", "Механик фото тіркей ала ма?"],
      };
    }
    if (/(фото|сурет|сызба|тірке|файл)/.test(q)) {
      return {
        reply:
          "Жүргізуші де, механик те 5 МиБ дейін PNG, JPEG немесе PDF тіркей алады. Механиктің фотосы төлем расталғаннан кейін (UNLOCKED) есеп ішінде толық ашылады.",
        suggestions: ["Zcash төлемі есепті қалай ашады?", "Механик нақты нені көреді?", "VIN бойынша көлік тарихы қалай жұмыс істейді?"],
      };
    }
    return {
      reply:
        "Мен AutoBrief ИИ-көмекшісімін. Сметаны талдау, VIN тарихы, 3D-бөлшектеу, құпиялылық және Zcash төлемі бойынша кез келген сұраққа жауап беремін.",
      suggestions: starterSuggestions("kk", role).slice(0, 3),
    };
  }

  // Russian (default)
  if (/(zcash|zec|оплат|кошел|затош|открыт|счёт|счет|разблок)/.test(q)) {
    return {
      reply:
        "Оплата в AutoBrief проходит через Zcash: до оплаты вы всегда видите краткое превью и точную цену в ZEC. После подтверждения транзакции (CONFIRMED) сервер автоматически открывает полный текст заключения и прикреплённые фото механика. Отправляйте точную сумму одним переводом — недоплата (UNDERPAID) не открывает доступ.",
      suggestions: ["Что именно увидит механик?", "Как работает история авто по VIN?", "Как прикрепить фото к заключению?"],
    };
  }
  if (/(приват|контакт|телефон|скр|данн|безопас|почему от эксперта)/.test(q)) {
    return {
      reply:
        "Приватность защищена на двух уровнях: Privacy Check прямо на вашем устройстве находит телефоны, email, VIN и госномера, а сервер физически не отдаёт механику исходный файл сметы, черновик и полный VIN. Очищенная история авто передаётся механику только по вашей отдельной галочке — без VIN и сумм выплат.",
      suggestions: ["Как работает оплата через Zcash?", "Как работает история авто по VIN?", "Что спросить у СТО перед дорогим ремонтом?"],
    };
  }
  if (/(истор|vin|вин|encar|copart|дтп|пробег|скрут)/.test(q)) {
    return {
      reply:
        "Блок «История автомобиля» добровольный: в черновике введите 17-значный VIN или загрузите отчёт (PDF/PNG/JPEG). AutoBrief покажет события по странам, подсветит прошлые зоны удара фиолетовым на 3D-модели и выделит находки: «Повторный ремонт», «Зона прошлого ДТП», «Salvage/тотал» и «Расхождение пробега».",
      suggestions: ["Что именно увидит механик?", "Что спросить у СТО перед дорогим ремонтом?", "Как работает оплата через Zcash?"],
    };
  }
  if (/(фото|картин|схем|прикреп|файл|pdf)/.test(q)) {
    return {
      reply:
        "И водитель, и механик могут прикреплять PNG, JPEG или PDF до 5 МиБ. Файл водителя используется только для AI-анализа и не передаётся механику. Фото или схему от механика водитель увидит в отчёте сразу после подтверждения оплаты (UNLOCKED) — до оплаты доступ закрыт сервером.",
      suggestions: ["Как работает оплата через Zcash?", "Что именно увидит механик?", "Как работает история авто по VIN?"],
    };
  }
  if (/(3d|3д|модел|разбор|гибрид|электр|мотор|детал)/.test(q)) {
    return {
      reply:
        "В 3D-студии 99 деталей без пересечений для 3 кузовов (седан, кроссовер, минивэн) и 3 типов привода (ДВС, гибрид, электро). Опишите симптом — AI 3D-локатор сам разберёт автомобиль и подсветит нужный узел, а клик по любой детали добавит её в заявку.",
      suggestions: ["Что спросить у СТО перед дорогим ремонтом?", "Как работает история авто по VIN?", "Как работает оплата через Zcash?"],
    };
  }
  if (/(сто|смет|турбин|развод|дорого|спрос|накрут)/.test(q)) {
    return {
      reply:
        "Перед дорогим ремонтом запросите у СТО 3 вещи: 1) распечатку кодов ошибок с пробегом, 2) замеры под нагрузкой (например, фактическое и заданное давление наддува), 3) артикулы и состояние деталей (оригинал/аналог). AutoBrief автоматически формирует эти вопросы из сметы и истории авто.",
      suggestions: ["Как работает история авто по VIN?", "Что именно увидит механик?", "Как работает оплата через Zcash?"],
    };
  }
  return {
    reply:
      role === "expert"
        ? "В кабинете эксперта вы видите утверждённое водителем описание (и очищенную историю, если водитель дал согласие). Напишите краткое превью до оплаты, полное заключение, при желании прикрепите фото/схему (PNG/JPEG/PDF до 5 МиБ) и укажите стоимость в ZEC."
        : "Я ИИ-помощник AutoBrief. Помогу разобраться со сметой СТО, историей авто по VIN, 3D-разборкой узлов, приватностью данных и оплатой в Zcash. Задайте любой вопрос или выберите подсказку ниже.",
    suggestions: starterSuggestions("ru", role).slice(0, 3),
  };
}
