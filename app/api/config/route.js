import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';

// Usando as variáveis com prefixo NEXT_PUBLIC_ (como estão no .env.local)
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Com RLS ligado em `configuracoes`, a gravação usa a chave de serviço (só no servidor).
const supabaseAnonKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Cliente criado sob demanda: sem as variáveis o build não pode falhar,
// apenas esta rota responde 503.
let supabase = null;
function getSupabase() {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (!supabase) supabase = createClient(supabaseUrl, supabaseAnonKey);
  return supabase;
}

function semConfiguracao() {
  return NextResponse.json(
    { erro: 'Supabase não configurado (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).' },
    { status: 503 }
  );
}

// GET: Buscar configurações
export async function GET() {
  const db = getSupabase();
  if (!db) return semConfiguracao();
  try {
    const { data, error } = await db
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'cemoa_config')
      .single();

    if (error) {
      // Se não encontrar registro, retorna vazio (sem erro)
      if (error.code === 'PGRST116') {
        return NextResponse.json({});
      }
      throw error;
    }

    return NextResponse.json(data?.valor || {});
  } catch (error) {
    console.error('Erro GET /api/config:', error);
    return NextResponse.json(
      { erro: 'Erro ao buscar configurações: ' + error.message },
      { status: 500 }
    );
  }
}

// POST: Salvar/atualizar configurações
export async function POST(request) {
  const gate = await requireAdmin(request);
  if (!gate.ok) return gate.response;
  const db = getSupabase();
  if (!db) return semConfiguracao();
  try {
    const dados = await request.json();

    // Validação: só aceita objeto válido (não array)
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
      return NextResponse.json(
        { erro: 'Dados inválidos: esperado um objeto.' },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from('configuracoes')
      .upsert(
        {
          chave: 'cemoa_config',
          valor: dados,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'chave' }
      )
      .select();

    if (error) throw error;

    return NextResponse.json({
      sucesso: true,
      mensagem: 'Configurações salvas com sucesso',
      data,
    });
  } catch (error) {
    console.error('Erro POST /api/config:', error);
    return NextResponse.json(
      { erro: 'Erro ao salvar: ' + error.message },
      { status: 500 }
    );
  }
}
