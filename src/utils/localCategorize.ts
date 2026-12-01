import type {
  CategorizeProductRequest,
  CategorizeProductResult,
  CategoryId,
  UnitType,
} from './aiCategorize';

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(text));
}

const EXPLICIT_UNIT_PACKAGE_RE =
  /\b(pacote|pct|caixa|cx|lata|garrafa|frasco|vidro|pote|bandeja|maco|cabeca|un|unid|unidade|unidades|sache|tablete|barra|rolo|bisnaga|tubo|refil|fardo|kit|combo|duzia)\b/;

const EXPLICIT_BULK_WEIGHT_RE = /\b(a granel|granel|kg|quilo|kilo)\b/;

// Proteção para itens de mercearia que podem ter palavras enganosas (ex: óleo vegetal, leite condensado)
const MERCEARIA_PRIORITY_PATTERNS: RegExp[] = [
  /\b(oleo|azeite|vinagre|molho|extrato de tomate|polpa de tomate|catchup|ketchup|mostarda|maionese|shoyu)\b/,
  /\b(leite condensado|creme de leite|leite de coco|leite em po|achocolatado em po|nescau|toddy|ovos|ovo)\b/,
  /\b(cafe em po|cafe soluvel|cafe torrado|cafe moido|capsula de cafe|cha em saquinho)\b/,
];

const HIGIENE_PATTERNS: RegExp[] = [
  /\b(sabonete|shampoo|xampu|condicionador|creme para pentear|creme de pentear|mascara capilar)\b/,
  /\b(pasta de dente|creme dental|escova de dente|fio dental|enxaguante bucal|antisseptico bucal)\b/,
  /\b(desodorante|antitranspirante|papel higienico|absorvente|fralda|lenco umedecido|cotonete|algodao)\b/,
  /\b(barbeador|prestobarba|lamina de barbear|espuma de barbear|hidratante|protetor solar|perfume|colonia)\b/,
  /\b(esmalte|acetona|removedor de esmalte|talco|preservativo|curativo|band aid)\b/,
];

const LIMPEZA_PATTERNS: RegExp[] = [
  /\b(detergente|sabao em po|sabao liquido|sabao em barra|sabao de coco|amaciante|agua sanitaria|qboa)\b/,
  /\b(desinfetante|multiuso|veja|ype|omo|ariel|brilhante|tixan|vanish|tira manchas|alvejante|cloro)\b/,
  /\b(esponja|bombril|palha de aco|pano de chao|flanela|saco de lixo|limpa vidro|lustra moveis)\b/,
  /\b(inseticida|sbp|baygon|alcool em gel|alcool 70|alcool de limpeza|cera liquida|odorizador)\b/,
  /\b(pedra sanitaria|lava roupas|lava loucas|limpa aluminio|vassoura|rodo|pa de lixo)\b/,
];

const BEBIDAS_PATTERNS: RegExp[] = [
  /\b(refrigerante|coca cola|coca-cola|coca|guarana|fanta|sprite|pepsi|sukita|kuat|soda|h2oh|schweppes)\b/,
  /\b(suco|nectar|refresco|del valle|tang|agua mineral|agua com gas|agua sem gas|agua tonica|agua de coco)\b/,
  /\b(cerveja|heineken|brahma|skol|antarctica|amstel|stella|budweiser|corona|original|bohemia|spaten|chopp)\b/,
  /\b(vinho|espumante|champagne|vodka|whisky|gin|cachaca|rum|tequila|licor|energetico|red bull|monster)\b/,
  /\b(isotonico|gatorade|powerade|leite integral|leite desnatado|leite semidesnatado|leite vegetal|leite de soja|leite de amendoas|leite de aveia|leite fermentado|yakult|toddynho|todinho|mate leao|cha pronto|cha gelado)\b/,
  /\bleite\b/,
];

const HORTIFRUTI_UNIT_PATTERNS: RegExp[] = [
  /\b(alface|couve|rucula|agriao|espinafre|cheiro verde|cheiro-verde|salsinha|salsa|cebolinha|coentro|hortela|manjericao|alecrim|brocolis|couve flor|couve-flor|repolho|acelga|chicoria|escarola|almeirao|abacaxi|coco verde|morango|tomate cereja|milho verde)\b/,
];

const HORTIFRUTI_KG_PATTERNS: RegExp[] = [
  /\b(cenoura|batata|batata doce|batata-doce|batata inglesa|tomate|cebola|cebola roxa|alho|banana|maca|laranja|limao|mamao|manga|uva|chuchu|abobrinha|abobora|moranga|beterraba|mandioca|aipim|macaxeira|inhame|cara|pimentao|pepino|pera|melao|melancia|goiaba|maracuja|abacate|bergamota|mexerica|tangerina|ponkan|kiwi|ameixa|pessego|nectarina|caqui|berinjela|jilo|quiabo|vagem|gengibre|rabanete|nabo|pimenta|verdura|legume|fruta)\b/,
];

const CARNES_KG_PATTERNS: RegExp[] = [
  /\b(carne|carne moida|bife|alcatra|picanha|patinho|contrafile|contra file|maminha|fraldinha|costela|acem|musculo|cupim|file mignon|lagarto|coxao mole|coxao duro|coxao|paleta|mignon|chambaril|rabada|figado|bisteca|lombo|pernil|costelinha|suino|porco)\b/,
  /\b(frango|peito de frango|coxa de frango|sobrecoxa|asa de frango|sassami|file de frango|galinha|peru|chester)\b/,
  /\b(peixe|tilapia|salmao|merluza|pescada|camarao|bacalhau|cacao|linguica|toscana|calabresa|paio|bacon|presunto|apresuntado|mortadela|peito de peru|salame|blanquet|mussarela|mucarela|queijo prato|queijo minas|queijo coalho|provolone|gorgonzola|parmesao|queijo|frios)\b/,
];

const CARNES_UNIT_PATTERNS: RegExp[] = [
  /\b(salsicha|hamburguer|nuggets|empanado|steak|almondega|manteiga|margarina|requeijao|cream cheese|iogurte|danone|danoninho|petit suisse|coalhada|ricota)\b/,
];

const OUTROS_PATTERNS: RegExp[] = [
  /\b(pilha|bateria|lampada|carvao|fosforo|isqueiro|vela|guardanapo|copo descartavel|prato descartavel|talher descartavel|papel aluminio|papel manteiga|filme plastico|papel filme)\b/,
  /\b(racao|petisco|areia higienica|areia de gato|tapete higienico|sacola|prendedor|varal|cola branca|cola escolar|cola instantanea|fita adesiva|durex|super bonder)\b/,
];

const MERCEARIA_PATTERNS: RegExp[] = [
  /\b(arroz|feijao|macarrao|espaguete|parafuso|penne|lasanha|talharim|farinha|fuba|amido|maizena|polvilho|aveia|granola|cereal|sucrilhos|acucar|adocante|sal|oregano|tempero|sazon|knorr|caldo|cafe|cha|pao|bisnaguinha|torrada|bolo|bolacha|biscoito|wafer|chocolate|bombom|bala|doce|gelatina|pudim|fermento|azeitona|milho|ervilha|atum|palmito|lentilha|grao de bico|pipoca|amendoim|castanha|nutella|geleia|mel|goiabada|miojo|lamen|tapioca|achocolatado)\b/,
];

function classifySingleItem(item: CategorizeProductRequest): {
  category: CategoryId;
  unitType: UnitType;
} {
  const normalizedName = normalizeText(
    `${item.name} ${item.brand || ''}`
  );
  const normalizedTags = normalizeText(item.rawCategory || '');
  const explicitUnit = EXPLICIT_UNIT_PACKAGE_RE.test(normalizedName);
  const explicitBulk = EXPLICIT_BULK_WEIGHT_RE.test(normalizedName);

  // 1. Proteger itens clássicos de mercearia (ex: óleo vegetal, leite condensado, ovos)
  if (hasAny(normalizedName, MERCEARIA_PRIORITY_PATTERNS)) {
    return { category: 'mercearia', unitType: 'unit' };
  }

  // 2. Higiene pessoal (antes de limpeza por causa de sabonete vs sabão)
  if (hasAny(normalizedName, HIGIENE_PATTERNS)) {
    return { category: 'higiene', unitType: 'unit' };
  }

  // 3. Limpeza
  if (hasAny(normalizedName, LIMPEZA_PATTERNS)) {
    return { category: 'limpeza', unitType: 'unit' };
  }

  // 4. Hortifruti por unidade/maço/cabeça (alface, cheiro-verde, couve, brócolis, etc.)
  if (hasAny(normalizedName, HORTIFRUTI_UNIT_PATTERNS)) {
    return {
      category: 'hortifruti',
      unitType: explicitBulk && !explicitUnit ? 'kg' : 'unit',
    };
  }

  // 5. Hortifruti por kg (cenoura, batata, tomate, cebola, frutas a granel)
  if (hasAny(normalizedName, HORTIFRUTI_KG_PATTERNS)) {
    return {
      category: 'hortifruti',
      unitType: explicitUnit ? 'unit' : 'kg',
    };
  }

  // 6. Carnes e Frios vendidos por unidade/pote (manteiga, margarina, iogurte, requeijão)
  if (hasAny(normalizedName, CARNES_UNIT_PATTERNS)) {
    return {
      category: 'carnes',
      unitType: explicitBulk && !explicitUnit ? 'kg' : 'unit',
    };
  }

  // 7. Carnes e Frios a granel (carne, frango, peixe, queijo, presunto, linguiça)
  if (hasAny(normalizedName, CARNES_KG_PATTERNS)) {
    return {
      category: 'carnes',
      unitType: explicitUnit ? 'unit' : 'kg',
    };
  }

  // 8. Bebidas (refrigerante, suco, água, cerveja, vinho, leite)
  if (hasAny(normalizedName, BEBIDAS_PATTERNS)) {
    return { category: 'bebidas', unitType: 'unit' };
  }

  // 9. Mercearia geral
  if (hasAny(normalizedName, MERCEARIA_PATTERNS)) {
    return { category: 'mercearia', unitType: 'unit' };
  }

  // 10. Outros (utilidades, pets, descartáveis)
  if (hasAny(normalizedName, OUTROS_PATTERNS)) {
    return { category: 'outros', unitType: 'unit' };
  }

  // 11. Fallback pelas tags do OpenFoodFacts quando o nome não bateu direto
  if (normalizedTags) {
    if (/(hygiene|cosmetic|soap|shampoo|toothpaste|deodorant|diaper)/.test(normalizedTags)) {
      return { category: 'higiene', unitType: 'unit' };
    }
    if (/(clean|detergent|laundry|disinfectant)/.test(normalizedTags)) {
      return { category: 'limpeza', unitType: 'unit' };
    }
    if (/(meat|poultry|beef|pork|fish|seafood|sausage|ham|cheese|dairy|yogurt)/.test(normalizedTags)) {
      return { category: 'carnes', unitType: explicitUnit ? 'unit' : 'kg' };
    }
    if (/(fruit|vegetable|produce|salad)/.test(normalizedTags)) {
      return { category: 'hortifruti', unitType: explicitUnit ? 'unit' : 'kg' };
    }
    if (/(beverage|drink|soda|soft drink|juice|water|beer|wine|milk)/.test(normalizedTags)) {
      return { category: 'bebidas', unitType: 'unit' };
    }
  }

  return { category: 'mercearia', unitType: 'unit' };
}

export function classifyProductsLocally(
  items: CategorizeProductRequest[]
): CategorizeProductResult[] {
  return items.map((item, index) => {
    const classified = classifySingleItem(item);
    return {
      index,
      category: classified.category,
      unitType: classified.unitType,
    };
  });
}
