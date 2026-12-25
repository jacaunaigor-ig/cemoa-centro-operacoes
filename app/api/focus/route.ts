import { NextResponse } from 'next/server';

type FocoBruto = {
  uf?: string;
  geometry: { coordinates: number[] };
  properties: Record<string, unknown>;
};

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const uf = (searchParams.get('uf') || 'AM').toUpperCase();
    if (!/^[A-Z]{2}$/.test(uf)) {
      return NextResponse.json({ success: false, error: 'UF inválida.' }, { status: 400 });
    }
    const pedido = Number.parseInt(searchParams.get('dias') || '7', 10);
    const dias = Number.isFinite(pedido) ? Math.min(30, Math.max(1, pedido)) : 7;
    
    const hoje = new Date();
    const dataLimite = new Date(hoje);
    dataLimite.setDate(hoje.getDate() - dias);
    
    // Formato da data: YYYY-MM-DD
    const startDate = dataLimite.toISOString().split('T')[0];
    const endDate = hoje.toISOString().split('T')[0];
    
    // 🔥 URL alternativa - API do INPE via Queimadas (formato GeoJSON)
    // Usando o endpoint que retorna dados por estado
    const url = `https://queimadas.dgi.inpe.br/queimadas/api/focos/estado/${uf}?dataInicio=${startDate}&dataFim=${endDate}`;
    
    
    const response = await fetch(url, {
      headers: { 
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; CEMOA/1.0)'
      },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    
    if (!response?.ok) {
      console.error('Erro na resposta do INPE:', response?.status ?? 'sem conexão');
      
      // Se a API oficial falhar, tenta a alternativa
      return await buscarFocosAlternativo(startDate, endDate, uf);
    }
    
    const dados = await response.json();
    
    // Processa os dados no formato GeoJSON (mais comum)
    let focos = [];
    if (dados.features) {
      focos = dados.features.map((f: FocoBruto) => ({
        latitude: f.geometry.coordinates[1],
        longitude: f.geometry.coordinates[0],
        datahora: f.properties.data_hora || f.properties.datahora,
        municipio: f.properties.municipio || f.properties.nome,
        uf: f.properties.uf || uf,
        satelite: f.properties.satelite || f.properties.sat,
        confianca: f.properties.confianca || f.properties.conf,
        bioma: f.properties.bioma
      }));
    } else if (Array.isArray(dados)) {
      focos = dados;
    }
    
    return NextResponse.json({ 
      success: true, 
      total: focos.length,
      focos: focos,
      fonte: 'INPE - Programa Queimadas',
      periodo: `${startDate} a ${endDate}`
    });
  } catch (error) {
    console.error('❌ Erro na API de focos:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'Erro ao buscar focos de calor do INPE',
        details: String(error)
      },
      { status: 500 }
    );
  }
}

// 🔄 Função alternativa usando a API do IndiMap
async function buscarFocosAlternativo(startDate: string, endDate: string, uf: string) {
  try {
    
    const url = `https://indimap.org/api/focos?startDate=${startDate}&endDate=${endDate}`;
    const response = await fetch(url, {
      headers: { 
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; CEMOA/1.0)'
      },
      signal: AbortSignal.timeout(15_000),
    });
    
    if (!response.ok) {
      throw new Error(`Erro na API alternativa: ${response.status}`);
    }
    
    const dados = await response.json();
    
    // Filtra por estado
    const focosFiltrados = Array.isArray(dados) 
      ? dados.filter((f: FocoBruto) => f.uf === uf)
      : [];
    
    return NextResponse.json({ 
      success: true, 
      total: focosFiltrados.length,
      focos: focosFiltrados,
      fonte: 'IndiMap (alternativa)',
      periodo: `${startDate} a ${endDate}`
    });
  } catch (error) {
    console.error('❌ Erro na API alternativa:', error);
    
    // Sem fonte oficial não há dado: nunca devolver foco fictício em painel de defesa civil.
    return NextResponse.json(
      {
        success: false,
        total: 0,
        focos: [],
        error: 'INPE e fonte alternativa sem resposta.',
        periodo: `${startDate} a ${endDate}`,
      },
      { status: 502 }
    );
  }
}
