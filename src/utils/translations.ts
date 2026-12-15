import { driverRegistry, teamRegistry } from './identity/registry';

export const CIRCUIT_TRANSLATIONS: Record<string, string> = {
    "Albert Park Grand Prix Circuit, Melbourne": "阿尔伯特公园赛道",
    "Albert Park Circuit": "阿尔伯特公园赛道",
    "Bahrain International Circuit, Sakhir": "巴林国际赛道",
    "Saudi Arabia Corniche Circuit, Jeddah": "吉达滨海赛道",
    "Jeddah Corniche Circuit, Jeddah": "吉达滨海赛道",
    "Melbourne Grand Prix Circuit": "墨尔本大奖赛赛道",
    "Autodromo Internazionale Enzo e Dino Ferrari, Imola": "伊莫拉赛道",
    "Miami International Autodrome, Miami Gardens": "迈阿密国际赛车场",
    "Miami International Autodrome, Miami": "迈阿密国际赛车场",
    "Circuit de Barcelona-Catalunya, Barcelona": "加泰罗尼亚赛道",
    "Circuit de Monaco, Monaco": "摩纳哥赛道",
    "Circuit de Monaco, Monte Carlo": "摩纳哥赛道",
    "Baku City Circuit, Baku": "巴库城市赛道",
    "Circuit Gilles-Villeneuve, Montréal": "吉尔·维伦纽夫赛道",
    "Red Bull Ring, Spielberg": "红牛环赛道",
    "Silverstone Circuit, Silverstone": "银石赛道",
    "Hungaroring, Budapest": "匈牙利大奖赛赛道",
    "Circuit de Spa-Francorchamps, Spa-Francorchamps": "斯帕-弗朗科尔尚赛道",
    "Circuit Zandvoort, Zandvoort": "赞德福特赛道",
    "Autodromo Nazionale Monza, Monza": "蒙扎国家赛车场",
    "Marina Bay Street Circuit, Marina Bay": "滨海湾市街赛道",
    "Marina Bay Street Circuit, Singapore": "滨海湾市街赛道",
    "Suzuka Circuit, Suzuka": "铃鹿赛道",
    "Circuit of The Americas, Austin": "美洲赛道",
    "Autódromo Hermanos Rodríguez, Mexico City": "罗德里格斯兄弟赛车场",
    "Autódromo José Carlos Pace, São Paulo": "因特拉戈斯赛道",
    "Las Vegas Strip Circuit, Las Vegas": "拉斯维加斯街道赛道",
    "Lusail International Circuit, Lusail": "卢塞尔国际赛道",
    "Yas Marina Circuit, Yas Island": "亚斯码头赛道",
    "Shanghai International Circuit, Shanghai": "上海国际赛车场",
    "Intercity Istanbul Park, Istanbul": "伊斯坦布尔赛道",
    "Sochi Autodrom, Sochi": "索契赛车场",
    "Circuit Paul Ricard, Le Castellet": "保罗·里卡德赛道",
    "Autódromo Internacional do Algarve, Portimão": "阿尔加维国际赛道",
    "Autódromo Nazionale di Monza": "蒙扎国家赛车场",
    "Circuit of the Americas": "美洲赛道",
    "Silverstone Circuit": "银石赛道",
    "Circuit de Monaco": "摩纳哥赛道",
    "Circuit de Spa-Francorchamps": "斯帕-弗朗科尔尚赛道",
    "Autódromo Hermanos Rodríguez": "罗德里格斯兄弟赛车场",
    "Hockenheimring": "霍根海姆赛道",
    "Nürburgring": "纽博格林赛道",
    "Kyalami Grand Prix Circuit": "凯拉米赛道",
    "Zolder": "佐尔德赛道",
    "Brands Hatch": "布兰兹-哈奇赛道",
    "Donington Park": "多宁顿公园赛道",
    "Magny-Cours": "马尼库尔赛道",
    "Sepang International Circuit": "雪邦国际赛道",
    "Valencia Street Circuit": "瓦伦西亚街道赛道",
    "Korea International Circuit": "韩国国际赛车场",
    "Buddh International Circuit": "佛陀国际赛车场",
    "Adelaide Street Circuit": "阿德莱德街道赛道",
    "Autódromo Internacional Nelson Piquet": "雅卡雷帕瓜赛道",
    "Phoenix Street Circuit": "菲尼克斯街道赛道",
    "Detroit Street Circuit": "底特律街道赛道",
    "Long Beach": "长滩街道赛道",
    "Watkins Glen": "沃特金斯峡谷赛道",
    "Indianapolis Motor Speedway": "印第安纳波利斯赛车场",
    "IFEMA Madrid Circuit": "马德里大奖赛赛道",
};

export const GP_TRANSLATIONS: Record<string, string> = {
    "Australian Grand Prix": "澳大利亚大奖赛",
    "Chinese Grand Prix": "中国大奖赛",
    "Japanese Grand Prix": "日本大奖赛",
    "Bahrain Grand Prix": "巴林大奖赛",
    "Saudi Arabian Grand Prix": "沙特阿拉伯大奖赛",
    "Miami Grand Prix": "迈阿密大奖赛",
    "Canadian Grand Prix": "加拿大大奖赛",
    "Grand Prix du Canada": "加拿大大奖赛",
    "Monaco Grand Prix": "摩纳哥大奖赛",
    "Portuguese Grand Prix": "葡萄牙大奖赛",
    "Spanish Grand Prix": "西班牙大奖赛",
    "Gran Premio de Barcelona-Catalunya": "巴塞罗那-加泰罗尼亚大奖赛",
    "Austrian Grand Prix": "奥地利大奖赛",
    "British Grand Prix": "英国大奖赛",
    "Belgian Grand Prix": "比利时大奖赛",
    "Hungarian Grand Prix": "匈牙利大奖赛",
    "Dutch Grand Prix": "荷兰大奖赛",
    "Italian Grand Prix": "意大利大奖赛",
    "Gran Premio d'Italia": "意大利大奖赛",
    "Gran Premio de España": "西班牙大奖赛",
    "Azerbaijan Grand Prix": "阿塞拜疆大奖赛",
    "Turkish Grand Prix": "土耳其大奖赛",
    "Singapore Grand Prix": "新加坡大奖赛",
    "United States Grand Prix": "美国大奖赛",
    "Mexico City Grand Prix": "墨西哥城大奖赛",
    "Gran Premio de la Ciudad de México": "墨西哥城大奖赛",
    "Sao Paulo Grand Prix": "圣保罗大奖赛",
    "Grande Prêmio de São Paulo": "圣保罗大奖赛",
    "Las Vegas Grand Prix": "拉斯维加斯大奖赛",
    "Qatar Grand Prix": "卡塔尔大奖赛",
    "Abu Dhabi Grand Prix": "阿布扎比大奖赛",
    "FORMULA 1 ARAMCO JAPANESE GRAND PRIX 2026": "一级方程式赛车阿美日本大奖赛",
    "FORMULA 1 ARAMCO PRE-SEASON TESTING 1 2026": "一级方程式阿美季前测试 1",
    "FORMULA 1 ARAMCO PRE-SEASON TESTING 2 2026": "一级方程式阿美季前测试 2",
    "FORMULA 1 AWS HUNGARIAN GRAND PRIX 2026": "一级方程式赛车AWS匈牙利大奖赛",
    "FORMULA 1 CRYPTO.COM MIAMI GRAND PRIX 2026": "一级方程式赛车Crypto.com迈阿密大奖赛",
    "FORMULA 1 ETIHAD AIRWAYS ABU DHABI GRAND PRIX 2026": "一级方程式赛车阿提哈德航空阿布扎比大奖赛",
    "FORMULA 1 GRAN PREMIO DE LA CIUDAD DE MÉXICO 2026": "一级方程式赛车墨西哥城大奖赛",
    "FORMULA 1 GULF AIR BAHRAIN GRAND PRIX 2026": "一级方程式赛车海湾航空巴林大奖赛",
    "FORMULA 1 HEINEKEN CHINESE GRAND PRIX 2026": "一级方程式赛车喜力中国大奖赛",
    "FORMULA 1 HEINEKEN DUTCH GRAND PRIX 2026": "一级方程式赛车喜力荷兰大奖赛",
    "FORMULA 1 HEINEKEN LAS VEGAS GRAND PRIX 2026": "一级方程式赛车喜力拉斯维加斯大奖赛",
    "FORMULA 1 LENOVO AUSTRIAN GRAND PRIX 2026": "一级方程式赛车联想奥地利大奖赛",
    "FORMULA 1 LENOVO GRAND PRIX DU CANADA 2026": "一级方程式赛车联想加拿大大奖赛",
    "FORMULA 1 LOUIS VUITTON GRAND PRIX DE MONACO 2026": "一级方程式赛车路易威登摩纳哥大奖赛",
    "FORMULA 1 MOËT & CHANDON BELGIAN GRAND PRIX 2026": "一级方程式赛车酩悦香槟比利时大奖赛",
    "FORMULA 1 MSC CRUISES GRAN PREMIO DE BARCELONA-CATALUNYA 2026": "一级方程式赛车地中海邮轮巴塞罗那-加泰罗尼亚大奖赛",
    "FORMULA 1 MSC CRUISES GRANDE PRÊMIO DE SÃO PAULO 2026": "一级方程式赛车地中海邮轮圣保罗大奖赛",
    "FORMULA 1 MSC CRUISES UNITED STATES GRAND PRIX 2026": "一级方程式赛车地中海邮轮美国大奖赛",
    "FORMULA 1 PIRELLI BRITISH GRAND PRIX 2026": "一级方程式赛车倍耐力英国大奖赛",
    "FORMULA 1 PIRELLI GRAN PREMIO D’ITALIA 2026": "一级方程式赛车倍耐力意大利大奖赛",
    "FORMULA 1 QATAR AIRWAYS AUSTRALIAN GRAND PRIX 2026": "一级方程式赛车卡塔尔航空澳大利亚大奖赛",
    "FORMULA 1 QATAR AIRWAYS AZERBAIJAN GRAND PRIX 2026": "一级方程式赛车卡塔尔航空阿塞拜疆大奖赛",
    "FORMULA 1 QATAR AIRWAYS QATAR GRAND PRIX 2026": "一级方程式赛车卡塔尔航空卡塔尔大奖赛",
    "FORMULA 1 SINGAPORE AIRLINES SINGAPORE GRAND PRIX 2026": "一级方程式赛车新加坡航空新加坡大奖赛",
    "FORMULA 1 STC SAUDI ARABIAN GRAND PRIX 2026": "一级方程式赛车STC沙特阿拉伯大奖赛",
    "FORMULA 1 TAG HEUER GRAN PREMIO DE ESPAÑA 2026": "一级方程式赛车泰格豪雅西班牙大奖赛",
};

export const TEAM_TRANSLATIONS: Record<string, string> = Object.fromEntries(
    teamRegistry.flatMap((team) => {
        const translation = team.name.zh || team.display.short || team.name.en;
        const aliases = [team.name.en, ...team.aliases, ...team.sourceKeys];
        return aliases.map((alias) => [alias, translation] as const);
    })
);

export const COUNTRY_TRANSLATIONS: Record<string, string> = {
    "Australia": "澳大利亚",
    "Bahrain": "巴林",
    "Saudi Arabia": "沙特阿拉伯",
    "Italy": "意大利",
    "USA": "美国",
    "United States": "美国",
    "Spain": "西班牙",
    "Monaco": "摩纳哥",
    "Azerbaijan": "阿塞拜疆",
    "Canada": "加拿大",
    "Austria": "奥地利",
    "Great Britain": "英国",
    "United Kingdom": "英国",
    "UK": "英国",
    "Hungary": "匈牙利",
    "Belgium": "比利时",
    "Netherlands": "荷兰",
    "Singapore": "新加坡",
    "Japan": "日本",
    "Mexico": "墨西哥",
    "Brazil": "巴西",
    "Qatar": "卡塔尔",
    "Abu Dhabi": "阿布扎比",
    "China": "中国",
    "France": "法国",
    "Portugal": "葡萄牙",
    "Russia": "俄罗斯",
    "Turkey": "土耳其",
    "Germany": "德国",
    "South Africa": "南非",
    "Argentina": "阿根廷",
    "Morocco": "摩洛哥",
    "Malaysia": "马来西亚",
    "Korea": "韩国",
    "India": "印度",
    "UAE": "阿联酋",
    "United Arab Emirates": "阿联酋",
    "South Korea": "韩国",
    "Vietnam": "越南",
    "Switzerland": "瑞士",
    "Sweden": "瑞典",
    "Mexico City": "墨西哥",
    "Styria": "施蒂利亚",
    "Eifel": "艾菲尔",
    "Tuscany": "托斯卡纳",
    "Emilia Romagna": "艾米利亚-罗马涅",
    "70th Anniversary": "70周年",
    "Pacific": "太平洋",
    "Europe": "欧洲",
    "AUSTRALIA": "澳大利亚",
    "CHINA": "中国",
    "JAPAN": "日本",
    "BAHRAIN": "巴林",
    "SAUDI ARABIA": "沙特阿拉伯",
    "MIAMI": "美国 · 迈阿密",
    "CANADA": "加拿大",
    "MONACO": "摩纳哥",
    "SPAIN": "西班牙",
    "AUSTRIA": "奥地利",
    "GREAT BRITAIN": "英国",
    "BELGIUM": "比利时",
    "HUNGARY": "匈牙利",
    "NETHERLANDS": "荷兰",
    "ITALY": "意大利",
    "AZERBAIJAN": "阿塞拜疆",
    "SINGAPORE": "新加坡",
    "UNITED STATES": "美国",
    "MEXICO": "墨西哥",
    "BRAZIL": "巴西",
    "LAS VEGAS": "美国 · 拉斯维加斯",
    "QATAR": "卡塔尔",
    "ABU DHABI": "阿布扎比",
    "BARCELONA-CATALUNYA": "西班牙 · 加泰罗尼亚",
    "UNITED KINGDOM": "英国",
};

const COUNTRY_TRANSLATIONS_LOWER: Record<string, string> = Object.fromEntries(
    Object.entries(COUNTRY_TRANSLATIONS).map(([key, value]) => [key.trim().toLowerCase(), value])
);

const GP_TRANSLATIONS_LOWER: Record<string, string> = Object.fromEntries(
    Object.entries(GP_TRANSLATIONS).map(([key, value]) => [key.trim().toLowerCase(), value])
);

/**
 * 统一翻译函数，支持真正不区分大小写的查找
 */
export const translateCountry = (country: string | undefined): string => {
    if (!country) return '';
    const trimmed = country.trim();
    return (
        COUNTRY_TRANSLATIONS[trimmed] ||
        COUNTRY_TRANSLATIONS[trimmed.toUpperCase()] ||
        COUNTRY_TRANSLATIONS_LOWER[trimmed.toLowerCase()] ||
        trimmed
    );
};

/**
 * 统一大奖赛名翻译函数，不区分大小写
 */
export const translateGrandPrix = (gpName: string | undefined): string => {
    if (!gpName) return '';
    const trimmed = gpName.trim();
    return (
        GP_TRANSLATIONS[trimmed] ||
        GP_TRANSLATIONS_LOWER[trimmed.toLowerCase()] ||
        trimmed
    );
};

export const DRIVER_TRANSLATIONS: Record<string, string> = Object.fromEntries(
    driverRegistry.flatMap((driver) => {
        const translation = `${driver.name.zh.first}${driver.name.zh.last}`;
        const aliases = [
            `${driver.name.en.first} ${driver.name.en.last}`.trim(),
            ...driver.aliases,
        ];
        return aliases.map((alias) => [alias, translation] as const);
    })
);
