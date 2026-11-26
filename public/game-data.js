// Liste des pays et capitales, et fonctions de comparaison des noms.
// Fichier partagé : chargé par la page du jeu ET par le serveur (qui arbitre les parties en ligne).
(function () {
const RAW = [
// [pays, capitale, continent, alias pays, alias capitale]
["Sénégal","Dakar","Afrique"],["Mali","Bamako","Afrique"],["Mauritanie","Nouakchott","Afrique"],["Guinée","Conakry","Afrique"],
["Gambie","Banjul","Afrique"],["Guinée-Bissau","Bissau","Afrique"],["Cap-Vert","Praia","Afrique",["Cabo Verde"]],
["Côte d'Ivoire","Yamoussoukro","Afrique"],["Burkina Faso","Ouagadougou","Afrique",["Burkina"]],["Niger","Niamey","Afrique"],
["Nigeria","Abuja","Afrique",["Nigéria"]],["Ghana","Accra","Afrique"],["Togo","Lomé","Afrique"],["Bénin","Porto-Novo","Afrique"],
["Sierra Leone","Freetown","Afrique"],["Liberia","Monrovia","Afrique",["Libéria"]],["Cameroun","Yaoundé","Afrique"],
["Tchad","N'Djamena","Afrique",[],["Ndjamena"]],["Gabon","Libreville","Afrique"],["Congo","Brazzaville","Afrique",["République du Congo","Congo-Brazzaville"]],
["RD Congo","Kinshasa","Afrique",["RDC","République démocratique du Congo","Congo-Kinshasa"]],["Centrafrique","Bangui","Afrique",["République centrafricaine"]],
["Guinée équatoriale","Malabo","Afrique"],["Maroc","Rabat","Afrique"],["Algérie","Alger","Afrique"],["Tunisie","Tunis","Afrique"],
["Libye","Tripoli","Afrique"],["Égypte","Le Caire","Afrique",[],["Caire"]],["Soudan","Khartoum","Afrique"],["Soudan du Sud","Djouba","Afrique",[],["Juba"]],
["Éthiopie","Addis-Abeba","Afrique"],["Érythrée","Asmara","Afrique"],["Djibouti","Djibouti","Afrique"],["Somalie","Mogadiscio","Afrique"],
["Kenya","Nairobi","Afrique"],["Ouganda","Kampala","Afrique"],["Rwanda","Kigali","Afrique"],["Burundi","Gitega","Afrique"],
["Tanzanie","Dodoma","Afrique"],["Angola","Luanda","Afrique"],["Zambie","Lusaka","Afrique"],["Malawi","Lilongwe","Afrique"],
["Zimbabwe","Harare","Afrique"],["Mozambique","Maputo","Afrique"],["Madagascar","Antananarivo","Afrique",[],["Tananarive"]],
["Afrique du Sud","Pretoria","Afrique",[],["Le Cap","Bloemfontein"]],["Namibie","Windhoek","Afrique"],["Botswana","Gaborone","Afrique"],
["Lesotho","Maseru","Afrique"],["Eswatini","Mbabane","Afrique",["Swaziland"]],["Maurice","Port-Louis","Afrique",["Île Maurice"]],
["Comores","Moroni","Afrique"],["Seychelles","Victoria","Afrique"],["Sao Tomé-et-Principe","Sao Tomé","Afrique"],
["France","Paris","Europe"],["Allemagne","Berlin","Europe"],["Espagne","Madrid","Europe"],["Portugal","Lisbonne","Europe"],
["Italie","Rome","Europe"],["Royaume-Uni","Londres","Europe",["Grande-Bretagne","Angleterre"]],["Irlande","Dublin","Europe"],
["Belgique","Bruxelles","Europe"],["Pays-Bas","Amsterdam","Europe",["Hollande"]],["Luxembourg","Luxembourg","Europe"],
["Suisse","Berne","Europe"],["Autriche","Vienne","Europe"],["Pologne","Varsovie","Europe"],["Tchéquie","Prague","Europe",["République tchèque"]],
["Slovaquie","Bratislava","Europe"],["Hongrie","Budapest","Europe"],["Roumanie","Bucarest","Europe"],["Bulgarie","Sofia","Europe"],
["Grèce","Athènes","Europe"],["Croatie","Zagreb","Europe"],["Serbie","Belgrade","Europe"],["Slovénie","Ljubljana","Europe"],
["Bosnie-Herzégovine","Sarajevo","Europe",["Bosnie"]],["Monténégro","Podgorica","Europe"],["Albanie","Tirana","Europe"],
["Macédoine du Nord","Skopje","Europe",["Macédoine"]],["Kosovo","Pristina","Europe"],["Danemark","Copenhague","Europe"],["Suède","Stockholm","Europe"],
["Norvège","Oslo","Europe"],["Finlande","Helsinki","Europe"],["Islande","Reykjavik","Europe"],["Estonie","Tallinn","Europe"],
["Lettonie","Riga","Europe"],["Lituanie","Vilnius","Europe"],["Ukraine","Kiev","Europe",[],["Kyiv"]],
["Biélorussie","Minsk","Europe",["Bélarus"]],["Moldavie","Chisinau","Europe",["Moldova"]],["Russie","Moscou","Europe"],
["Malte","La Valette","Europe",[],["Valette","Valletta"]],["Chypre","Nicosie","Europe"],["Monaco","Monaco","Europe"],
["Andorre","Andorre-la-Vieille","Europe"],["Liechtenstein","Vaduz","Europe"],["Saint-Marin","Saint-Marin","Europe"],["Vatican","Vatican","Europe"],
["Chine","Pékin","Asie",[],["Beijing"]],["Japon","Tokyo","Asie"],["Corée du Sud","Séoul","Asie"],["Corée du Nord","Pyongyang","Asie"],
["Inde","New Delhi","Asie",[],["Delhi"]],["Pakistan","Islamabad","Asie"],["Bangladesh","Dacca","Asie",[],["Dhaka"]],
["Népal","Katmandou","Asie"],["Bhoutan","Thimphou","Asie"],["Sri Lanka","Colombo","Asie",[],["Sri Jayawardenapura Kotte"]],["Maldives","Malé","Asie"],
["Thaïlande","Bangkok","Asie"],["Viêt Nam","Hanoï","Asie",["Vietnam"]],["Cambodge","Phnom Penh","Asie"],
["Laos","Vientiane","Asie"],["Birmanie","Naypyidaw","Asie",["Myanmar"]],["Malaisie","Kuala Lumpur","Asie"],["Singapour","Singapour","Asie"],
["Indonésie","Jakarta","Asie"],["Philippines","Manille","Asie"],["Brunei","Bandar Seri Begawan","Asie"],["Timor oriental","Dili","Asie",["Timor-Leste"]],
["Mongolie","Oulan-Bator","Asie"],["Kazakhstan","Astana","Asie"],["Ouzbékistan","Tachkent","Asie"],["Kirghizistan","Bichkek","Asie"],
["Tadjikistan","Douchanbé","Asie"],["Turkménistan","Achgabat","Asie"],["Afghanistan","Kaboul","Asie"],["Iran","Téhéran","Asie"],["Irak","Bagdad","Asie"],
["Arabie saoudite","Riyad","Asie"],["Émirats arabes unis","Abou Dabi","Asie",["Émirats"],["Abu Dhabi"]],["Qatar","Doha","Asie"],
["Bahreïn","Manama","Asie"],["Koweït","Koweït","Asie"],["Oman","Mascate","Asie"],["Yémen","Sanaa","Asie"],["Jordanie","Amman","Asie"],["Liban","Beyrouth","Asie"],
["Syrie","Damas","Asie"],["Israël","Jérusalem","Asie"],["Palestine","Ramallah","Asie"],["Turquie","Ankara","Asie"],["Géorgie","Tbilissi","Asie"],["Arménie","Erevan","Asie"],["Azerbaïdjan","Bakou","Asie"],
["États-Unis","Washington","Amériques",["USA","Amérique"]],["Canada","Ottawa","Amériques"],["Mexique","Mexico","Amériques"],
["Cuba","La Havane","Amériques",[],["Havane"]],["Haïti","Port-au-Prince","Amériques"],["République dominicaine","Saint-Domingue","Amériques"],
["Jamaïque","Kingston","Amériques"],["Bahamas","Nassau","Amériques"],["Barbade","Bridgetown","Amériques"],["Trinité-et-Tobago","Port-d'Espagne","Amériques"],
["Grenade","Saint-Georges","Amériques"],["Dominique","Roseau","Amériques"],["Sainte-Lucie","Castries","Amériques"],
["Saint-Vincent-et-les-Grenadines","Kingstown","Amériques"],["Saint-Christophe-et-Niévès","Basseterre","Amériques"],["Antigua-et-Barbuda","Saint John's","Amériques"],
["Belize","Belmopan","Amériques"],["Guatemala","Guatemala","Amériques"],["Honduras","Tegucigalpa","Amériques"],
["Salvador","San Salvador","Amériques",["El Salvador"]],["Nicaragua","Managua","Amériques"],["Costa Rica","San José","Amériques"],
["Panama","Panama","Amériques"],["Colombie","Bogota","Amériques"],["Venezuela","Caracas","Amériques"],["Équateur","Quito","Amériques"],
["Pérou","Lima","Amériques"],["Bolivie","Sucre","Amériques",[],["La Paz"]],["Chili","Santiago","Amériques"],["Argentine","Buenos Aires","Amériques"],
["Uruguay","Montevideo","Amériques"],["Paraguay","Asuncion","Amériques"],["Brésil","Brasilia","Amériques"],["Guyana","Georgetown","Amériques"],
["Suriname","Paramaribo","Amériques"],
["Australie","Canberra","Océanie"],["Nouvelle-Zélande","Wellington","Océanie"],["Papouasie-Nouvelle-Guinée","Port Moresby","Océanie"],
["Fidji","Suva","Océanie"],["Samoa","Apia","Océanie"],["Vanuatu","Port-Vila","Océanie"],["Tonga","Nuku'alofa","Océanie"],
["Îles Salomon","Honiara","Océanie",["Salomon"]],["Kiribati","Tarawa","Océanie"],["Tuvalu","Funafuti","Océanie"],["Nauru","Yaren","Océanie"],
["Palaos","Ngerulmud","Océanie"],["Micronésie","Palikir","Océanie"],["Îles Marshall","Majuro","Océanie",["Marshall"]]
];
const DATA = RAW.map(([p,c,k,ap=[],ac=[]])=>({p,c,k,ap,ac}));
const key = s => s.normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z]/g,"");
function buildNames(theme){
  const m = new Map();
  DATA.forEach(d=>{
    const list = theme==="pays" ? [d.p,...d.ap] : [d.c,...d.ac];
    list.forEach(n=>{ if(n===n.toUpperCase()) return; const k=key(n); if(k&&!m.has(k)) m.set(k,list[0]); });
  });
  return m;
}

const api = { RAW, DATA, key, buildNames };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else Object.assign(window, api);
})();
