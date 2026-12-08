// Gerado por `npm run db:types`. Não edite à mão.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1'
  }
  "public": {
          Tables: {
            "asaas_eventos": {
                  Row: {
                    "erro": string | null,"evento": string,"id": string,"pagamento_id": string | null,"payload": NonNullable<Json>,"processado_em": string | null,"recebido_em": string,"resultado": string | null,"tentativas": number
                  }
                  ComputedFields: never
                  Insert: {
                    "erro"?: string | null,"evento": string,"id": string,"pagamento_id"?: string | null,"payload": NonNullable<Json>,"processado_em"?: string | null,"recebido_em"?: string,"resultado"?: string | null,"tentativas"?: number
                  }
                  Update: {
                    "erro"?: string | null,"evento"?: string,"id"?: string,"pagamento_id"?: string | null,"payload"?: NonNullable<Json>,"processado_em"?: string | null,"recebido_em"?: string,"resultado"?: string | null,"tentativas"?: number
                  }
                  Relationships: [
                    
                  ]
                },"assinatura_historico": {
                  Row: {
                    "acao": string,"created_at": string,"detalhes": NonNullable<Json>,"feito_por": string | null,"id": number,"loja_id": string | null,"observacao": string | null,"plano_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acao": string,"created_at"?: string,"detalhes"?: NonNullable<Json>,"feito_por"?: string | null,"id"?: never,"loja_id"?: string | null,"observacao"?: string | null,"plano_id"?: string | null
                  }
                  Update: {
                    "acao"?: string,"created_at"?: string,"detalhes"?: NonNullable<Json>,"feito_por"?: string | null,"id"?: never,"loja_id"?: string | null,"observacao"?: string | null,"plano_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "assinatura_historico_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assinatura_historico_plano_id_fkey"
      columns: ["plano_id"]
isOneToOne: false
      referencedRelation: "planos"
      referencedColumns: ["id"]
    }
                  ]
                },"assinaturas": {
                  Row: {
                    "asaas_cliente_id": string | null,"bloqueada": boolean,"ciclo": Database["public"]['Enums']["ciclo_cobranca"],"ciclo_proximo": Database["public"]['Enums']["ciclo_cobranca"] | null,"cortesia_ate": string | null,"created_at": string,"desconto_centavos": number,"desconto_meses": number | null,"dia_vencimento": number,"dono_documento": string,"dono_email": string,"dono_nome": string,"dono_whatsapp": string,"liberada": boolean,"liberada_ate": string | null,"loja_id": string,"plano_id": string,"plano_proximo_id": string | null,"updated_at": string,"valor_centavos": number,"valor_personalizado": boolean,"valor_proximo_centavos": number | null,"valor_proximo_personalizado": boolean | null,"_mensal_equivalente": number | null,"_proxima_prevista": Json | null,"_proximo_vencimento": string | null
                  }
                  ComputedFields: "_mensal_equivalente" | "_proxima_prevista" | "_proximo_vencimento"
                  Insert: {
                    "asaas_cliente_id"?: string | null,"bloqueada"?: boolean,"ciclo"?: Database["public"]['Enums']["ciclo_cobranca"],"ciclo_proximo"?: Database["public"]['Enums']["ciclo_cobranca"] | null,"cortesia_ate"?: string | null,"created_at"?: string,"desconto_centavos"?: number,"desconto_meses"?: number | null,"dia_vencimento": number,"dono_documento": string,"dono_email": string,"dono_nome": string,"dono_whatsapp": string,"liberada"?: boolean,"liberada_ate"?: string | null,"loja_id": string,"plano_id": string,"plano_proximo_id"?: string | null,"updated_at"?: string,"valor_centavos": number,"valor_personalizado"?: boolean,"valor_proximo_centavos"?: number | null,"valor_proximo_personalizado"?: boolean | null
                  }
                  Update: {
                    "asaas_cliente_id"?: string | null,"bloqueada"?: boolean,"ciclo"?: Database["public"]['Enums']["ciclo_cobranca"],"ciclo_proximo"?: Database["public"]['Enums']["ciclo_cobranca"] | null,"cortesia_ate"?: string | null,"created_at"?: string,"desconto_centavos"?: number,"desconto_meses"?: number | null,"dia_vencimento"?: number,"dono_documento"?: string,"dono_email"?: string,"dono_nome"?: string,"dono_whatsapp"?: string,"liberada"?: boolean,"liberada_ate"?: string | null,"loja_id"?: string,"plano_id"?: string,"plano_proximo_id"?: string | null,"updated_at"?: string,"valor_centavos"?: number,"valor_personalizado"?: boolean,"valor_proximo_centavos"?: number | null,"valor_proximo_personalizado"?: boolean | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "assinaturas_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: true
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assinaturas_plano_id_fkey"
      columns: ["plano_id"]
isOneToOne: false
      referencedRelation: "planos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assinaturas_plano_proximo_id_fkey"
      columns: ["plano_proximo_id"]
isOneToOne: false
      referencedRelation: "planos"
      referencedColumns: ["id"]
    }
                  ]
                },"bicos": {
                  Row: {
                    "ativo": boolean,"id": string,"loja_id": string,"numero": number,"tanque_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"id"?: string,"loja_id": string,"numero": number,"tanque_id": string
                  }
                  Update: {
                    "ativo"?: boolean,"id"?: string,"loja_id"?: string,"numero"?: number,"tanque_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bicos_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bicos_loja_id_tanque_id_fkey"
      columns: ["loja_id","tanque_id"]
isOneToOne: false
      referencedRelation: "tanques"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"caixa_movimentos": {
                  Row: {
                    "caixa_id": string,"created_at": string,"criado_por": string,"id": string,"loja_id": string,"motivo": string | null,"tipo": Database["public"]['Enums']["tipo_movimento"],"valor_centavos": number,"venda_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "caixa_id": string,"created_at"?: string,"criado_por": string,"id"?: string,"loja_id": string,"motivo"?: string | null,"tipo": Database["public"]['Enums']["tipo_movimento"],"valor_centavos": number,"venda_id"?: string | null
                  }
                  Update: {
                    "caixa_id"?: string,"created_at"?: string,"criado_por"?: string,"id"?: string,"loja_id"?: string,"motivo"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_movimento"],"valor_centavos"?: number,"venda_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "caixa_movimentos_loja_id_caixa_id_fkey"
      columns: ["loja_id","caixa_id"]
isOneToOne: false
      referencedRelation: "caixas"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "caixa_movimentos_venda_fkey"
      columns: ["loja_id","venda_id"]
isOneToOne: false
      referencedRelation: "vendas"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"caixas": {
                  Row: {
                    "aberto_em": string,"contado_centavos": number | null,"deixado_centavos": number | null,"diferenca_centavos": number | null,"esperado_centavos": number | null,"fechado_em": string | null,"fechado_por": string | null,"fundo_centavos": number,"id": string,"loja_id": string,"numero": number,"observacao": string | null,"operador_id": string,"resumo": Json | null,"status": Database["public"]['Enums']["status_caixa"]
                  }
                  ComputedFields: never
                  Insert: {
                    "aberto_em"?: string,"contado_centavos"?: number | null,"deixado_centavos"?: number | null,"diferenca_centavos"?: number | null,"esperado_centavos"?: number | null,"fechado_em"?: string | null,"fechado_por"?: string | null,"fundo_centavos": number,"id"?: string,"loja_id": string,"numero": number,"observacao"?: string | null,"operador_id": string,"resumo"?: Json | null,"status"?: Database["public"]['Enums']["status_caixa"]
                  }
                  Update: {
                    "aberto_em"?: string,"contado_centavos"?: number | null,"deixado_centavos"?: number | null,"diferenca_centavos"?: number | null,"esperado_centavos"?: number | null,"fechado_em"?: string | null,"fechado_por"?: string | null,"fundo_centavos"?: number,"id"?: string,"loja_id"?: string,"numero"?: number,"observacao"?: string | null,"operador_id"?: string,"resumo"?: Json | null,"status"?: Database["public"]['Enums']["status_caixa"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "caixas_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"categorias": {
                  Row: {
                    "created_at": string,"exemplo": boolean,"id": string,"loja_id": string,"nome": string,"ordem": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"exemplo"?: boolean,"id"?: string,"loja_id": string,"nome": string,"ordem"?: number
                  }
                  Update: {
                    "created_at"?: string,"exemplo"?: boolean,"id"?: string,"loja_id"?: string,"nome"?: string,"ordem"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "categorias_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"clientes": {
                  Row: {
                    "ativo": boolean,"created_at": string,"documento": string | null,"endereco": string | null,"id": string,"limite_credito_centavos": number | null,"loja_id": string,"nome": string,"observacoes": string | null,"telefone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"created_at"?: string,"documento"?: string | null,"endereco"?: string | null,"id"?: string,"limite_credito_centavos"?: number | null,"loja_id": string,"nome": string,"observacoes"?: string | null,"telefone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "ativo"?: boolean,"created_at"?: string,"documento"?: string | null,"endereco"?: string | null,"id"?: string,"limite_credito_centavos"?: number | null,"loja_id"?: string,"nome"?: string,"observacoes"?: string | null,"telefone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clientes_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"contadores": {
                  Row: {
                    "chave": string,"loja_id": string,"valor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "chave": string,"loja_id": string,"valor"?: number
                  }
                  Update: {
                    "chave"?: string,"loja_id"?: string,"valor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contadores_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"convites": {
                  Row: {
                    "aceito_em": string | null,"aceito_por": string | null,"cancelado_em": string | null,"created_at": string,"criado_por": string | null,"email": string | null,"expira_em": string,"id": string,"loja_id": string,"nome": string | null,"papel": Database["public"]['Enums']["papel"],"telefone": string | null,"token_hash": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aceito_em"?: string | null,"aceito_por"?: string | null,"cancelado_em"?: string | null,"created_at"?: string,"criado_por"?: string | null,"email"?: string | null,"expira_em"?: string,"id"?: string,"loja_id": string,"nome"?: string | null,"papel"?: Database["public"]['Enums']["papel"],"telefone"?: string | null,"token_hash"?: string | null
                  }
                  Update: {
                    "aceito_em"?: string | null,"aceito_por"?: string | null,"cancelado_em"?: string | null,"created_at"?: string,"criado_por"?: string | null,"email"?: string | null,"expira_em"?: string,"id"?: string,"loja_id"?: string,"nome"?: string | null,"papel"?: Database["public"]['Enums']["papel"],"telefone"?: string | null,"token_hash"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "convites_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"estoque_movimentos": {
                  Row: {
                    "created_at": string,"criado_por": string,"custo_medio_centavos": number | null,"custo_unitario_centavos": number | null,"documento": string | null,"estava_contado": boolean,"fornecedor": string | null,"id": string,"loja_id": string,"motivo": string | null,"produto_id": string,"quantidade": number,"saldo_anterior": number,"saldo_novo": number,"tanque_id": string | null,"tipo": Database["public"]['Enums']["tipo_mov_estoque"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"criado_por": string,"custo_medio_centavos"?: number | null,"custo_unitario_centavos"?: number | null,"documento"?: string | null,"estava_contado": boolean,"fornecedor"?: string | null,"id"?: string,"loja_id": string,"motivo"?: string | null,"produto_id": string,"quantidade": number,"saldo_anterior": number,"saldo_novo": number,"tanque_id"?: string | null,"tipo": Database["public"]['Enums']["tipo_mov_estoque"]
                  }
                  Update: {
                    "created_at"?: string,"criado_por"?: string,"custo_medio_centavos"?: number | null,"custo_unitario_centavos"?: number | null,"documento"?: string | null,"estava_contado"?: boolean,"fornecedor"?: string | null,"id"?: string,"loja_id"?: string,"motivo"?: string | null,"produto_id"?: string,"quantidade"?: number,"saldo_anterior"?: number,"saldo_novo"?: number,"tanque_id"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_mov_estoque"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "estoque_movimentos_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estoque_movimentos_loja_id_produto_id_fkey"
      columns: ["loja_id","produto_id"]
isOneToOne: false
      referencedRelation: "produtos"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "estoque_movimentos_loja_id_tanque_id_fkey"
      columns: ["loja_id","tanque_id"]
isOneToOne: false
      referencedRelation: "tanques"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"funcionarios": {
                  Row: {
                    "ativo": boolean,"created_at": string,"funcao": Database["public"]['Enums']["funcao_funcionario"],"id": string,"loja_id": string,"nome": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"created_at"?: string,"funcao"?: Database["public"]['Enums']["funcao_funcionario"],"id"?: string,"loja_id": string,"nome": string,"user_id"?: string | null
                  }
                  Update: {
                    "ativo"?: boolean,"created_at"?: string,"funcao"?: Database["public"]['Enums']["funcao_funcionario"],"id"?: string,"loja_id"?: string,"nome"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "funcionarios_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"lojas": {
                  Row: {
                    "balanca_digitos_codigo": number,"balanca_digitos_valor": number,"balanca_prefixo": string,"balanca_tipo": string,"chave_pix": string | null,"cnpj": string | null,"created_at": string,"criada_por": string | null,"demo": boolean,"desconto_max_operador": number,"id": string,"nome": string,"segmento": Database["public"]['Enums']["segmento"],"telefone": string | null,"updated_at": string,"venda_sem_estoque": Database["public"]['Enums']["politica_estoque"]
                  }
                  ComputedFields: never
                  Insert: {
                    "balanca_digitos_codigo"?: number,"balanca_digitos_valor"?: number,"balanca_prefixo"?: string,"balanca_tipo"?: string,"chave_pix"?: string | null,"cnpj"?: string | null,"created_at"?: string,"criada_por"?: string | null,"demo"?: boolean,"desconto_max_operador"?: number,"id"?: string,"nome": string,"segmento": Database["public"]['Enums']["segmento"],"telefone"?: string | null,"updated_at"?: string,"venda_sem_estoque"?: Database["public"]['Enums']["politica_estoque"]
                  }
                  Update: {
                    "balanca_digitos_codigo"?: number,"balanca_digitos_valor"?: number,"balanca_prefixo"?: string,"balanca_tipo"?: string,"chave_pix"?: string | null,"cnpj"?: string | null,"created_at"?: string,"criada_por"?: string | null,"demo"?: boolean,"desconto_max_operador"?: number,"id"?: string,"nome"?: string,"segmento"?: Database["public"]['Enums']["segmento"],"telefone"?: string | null,"updated_at"?: string,"venda_sem_estoque"?: Database["public"]['Enums']["politica_estoque"]
                  }
                  Relationships: [
                    
                  ]
                },"membros": {
                  Row: {
                    "ativo": boolean,"created_at": string,"loja_id": string,"papel": Database["public"]['Enums']["papel"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"created_at"?: string,"loja_id": string,"papel"?: Database["public"]['Enums']["papel"],"user_id": string
                  }
                  Update: {
                    "ativo"?: boolean,"created_at"?: string,"loja_id"?: string,"papel"?: Database["public"]['Enums']["papel"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membros_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"mensalidades": {
                  Row: {
                    "asaas_id": string | null,"ciclo": Database["public"]['Enums']["ciclo_cobranca"],"comprovante_url": string | null,"created_at": string,"desconto_centavos": number,"forma_pagamento": string | null,"id": string,"link_pagamento": string | null,"loja_id": string,"observacao": string | null,"paga_em": string | null,"paga_pelo_asaas": boolean,"plano_nome": string,"registrada_por": string | null,"status": Database["public"]['Enums']["status_mensalidade"],"valor_bruto_centavos": number,"valor_centavos": number,"valor_pago_centavos": number | null,"vencimento": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asaas_id"?: string | null,"ciclo": Database["public"]['Enums']["ciclo_cobranca"],"comprovante_url"?: string | null,"created_at"?: string,"desconto_centavos"?: number,"forma_pagamento"?: string | null,"id"?: string,"link_pagamento"?: string | null,"loja_id": string,"observacao"?: string | null,"paga_em"?: string | null,"paga_pelo_asaas"?: boolean,"plano_nome": string,"registrada_por"?: string | null,"status"?: Database["public"]['Enums']["status_mensalidade"],"valor_bruto_centavos": number,"valor_centavos": number,"valor_pago_centavos"?: number | null,"vencimento": string
                  }
                  Update: {
                    "asaas_id"?: string | null,"ciclo"?: Database["public"]['Enums']["ciclo_cobranca"],"comprovante_url"?: string | null,"created_at"?: string,"desconto_centavos"?: number,"forma_pagamento"?: string | null,"id"?: string,"link_pagamento"?: string | null,"loja_id"?: string,"observacao"?: string | null,"paga_em"?: string | null,"paga_pelo_asaas"?: boolean,"plano_nome"?: string,"registrada_por"?: string | null,"status"?: Database["public"]['Enums']["status_mensalidade"],"valor_bruto_centavos"?: number,"valor_centavos"?: number,"valor_pago_centavos"?: number | null,"vencimento"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mensalidades_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"perfis": {
                  Row: {
                    "created_at": string,"id": string,"nome": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"nome"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"nome"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"planos": {
                  Row: {
                    "ativo": boolean,"created_at": string,"descricao": string | null,"id": string,"max_caixas": number | null,"max_usuarios": number | null,"nome": string,"ordem": number,"segmentos": (Database["public"]['Enums']["segmento"])[],"updated_at": string,"valor_anual_centavos": number | null,"valor_mensal_centavos": number
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"created_at"?: string,"descricao"?: string | null,"id"?: string,"max_caixas"?: number | null,"max_usuarios"?: number | null,"nome": string,"ordem"?: number,"segmentos"?: (Database["public"]['Enums']["segmento"])[],"updated_at"?: string,"valor_anual_centavos"?: number | null,"valor_mensal_centavos": number
                  }
                  Update: {
                    "ativo"?: boolean,"created_at"?: string,"descricao"?: string | null,"id"?: string,"max_caixas"?: number | null,"max_usuarios"?: number | null,"nome"?: string,"ordem"?: number,"segmentos"?: (Database["public"]['Enums']["segmento"])[],"updated_at"?: string,"valor_anual_centavos"?: number | null,"valor_mensal_centavos"?: number
                  }
                  Relationships: [
                    
                  ]
                },"produto_codigos": {
                  Row: {
                    "codigo": string,"criado_em": string,"criado_por": string | null,"id": string,"loja_id": string,"produto_id": string,"removido_em": string | null,"removido_por": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "codigo": string,"criado_em"?: string,"criado_por"?: string | null,"id"?: string,"loja_id": string,"produto_id": string,"removido_em"?: string | null,"removido_por"?: string | null
                  }
                  Update: {
                    "codigo"?: string,"criado_em"?: string,"criado_por"?: string | null,"id"?: string,"loja_id"?: string,"produto_id"?: string,"removido_em"?: string | null,"removido_por"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "produto_codigos_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "produto_codigos_loja_id_produto_id_fkey"
      columns: ["loja_id","produto_id"]
isOneToOne: false
      referencedRelation: "produtos"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"produto_custos": {
                  Row: {
                    "custo_centavos": number,"loja_id": string,"produto_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "custo_centavos"?: number,"loja_id": string,"produto_id": string,"updated_at"?: string
                  }
                  Update: {
                    "custo_centavos"?: number,"loja_id"?: string,"produto_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "produto_custos_loja_id_produto_id_fkey"
      columns: ["loja_id","produto_id"]
isOneToOne: false
      referencedRelation: "produtos"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"produtos": {
                  Row: {
                    "ativo": boolean,"categoria_id": string | null,"codigo_balanca": string | null,"combustivel": boolean,"controla_estoque": boolean,"created_at": string,"estoque": number,"estoque_contado_em": string | null,"estoque_minimo": number,"exemplo": boolean,"id": string,"loja_id": string,"nome": string,"preco_caixa_centavos": number | null,"preco_centavos": number,"unidade": Database["public"]['Enums']["unidade"],"unidades_caixa": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"categoria_id"?: string | null,"codigo_balanca"?: string | null,"combustivel"?: boolean,"controla_estoque"?: boolean,"created_at"?: string,"estoque"?: number,"estoque_contado_em"?: string | null,"estoque_minimo"?: number,"exemplo"?: boolean,"id"?: string,"loja_id": string,"nome": string,"preco_caixa_centavos"?: number | null,"preco_centavos": number,"unidade"?: Database["public"]['Enums']["unidade"],"unidades_caixa"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "ativo"?: boolean,"categoria_id"?: string | null,"codigo_balanca"?: string | null,"combustivel"?: boolean,"controla_estoque"?: boolean,"created_at"?: string,"estoque"?: number,"estoque_contado_em"?: string | null,"estoque_minimo"?: number,"exemplo"?: boolean,"id"?: string,"loja_id"?: string,"nome"?: string,"preco_caixa_centavos"?: number | null,"preco_centavos"?: number,"unidade"?: Database["public"]['Enums']["unidade"],"unidades_caixa"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "produtos_loja_id_categoria_id_fkey"
      columns: ["loja_id","categoria_id"]
isOneToOne: false
      referencedRelation: "categorias"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "produtos_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"recebimentos": {
                  Row: {
                    "caixa_id": string,"chave_idempotencia": string,"cliente_id": string,"created_at": string,"criado_por": string,"estornado_em": string | null,"estornado_por": string | null,"forma": Database["public"]['Enums']["forma_pagamento"],"id": string,"loja_id": string,"motivo_estorno": string | null,"numero": number,"observacao": string | null,"recebido_centavos": number,"troco_centavos": number,"valor_centavos": number
                  }
                  ComputedFields: never
                  Insert: {
                    "caixa_id": string,"chave_idempotencia": string,"cliente_id": string,"created_at"?: string,"criado_por": string,"estornado_em"?: string | null,"estornado_por"?: string | null,"forma": Database["public"]['Enums']["forma_pagamento"],"id"?: string,"loja_id": string,"motivo_estorno"?: string | null,"numero": number,"observacao"?: string | null,"recebido_centavos": number,"troco_centavos"?: number,"valor_centavos": number
                  }
                  Update: {
                    "caixa_id"?: string,"chave_idempotencia"?: string,"cliente_id"?: string,"created_at"?: string,"criado_por"?: string,"estornado_em"?: string | null,"estornado_por"?: string | null,"forma"?: Database["public"]['Enums']["forma_pagamento"],"id"?: string,"loja_id"?: string,"motivo_estorno"?: string | null,"numero"?: number,"observacao"?: string | null,"recebido_centavos"?: number,"troco_centavos"?: number,"valor_centavos"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "recebimentos_loja_id_caixa_id_fkey"
      columns: ["loja_id","caixa_id"]
isOneToOne: false
      referencedRelation: "caixas"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "recebimentos_loja_id_cliente_id_fkey"
      columns: ["loja_id","cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "recebimentos_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    }
                  ]
                },"saas_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"saas_alertas": {
                  Row: {
                    "chave": string,"created_at": string,"detalhes": NonNullable<Json>,"id": number,"loja_id": string | null,"mensagem": string,"mensalidade_id": string | null,"resolvido_em": string | null,"resolvido_por": string | null,"tipo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chave": string,"created_at"?: string,"detalhes"?: NonNullable<Json>,"id"?: never,"loja_id"?: string | null,"mensagem": string,"mensalidade_id"?: string | null,"resolvido_em"?: string | null,"resolvido_por"?: string | null,"tipo": string
                  }
                  Update: {
                    "chave"?: string,"created_at"?: string,"detalhes"?: NonNullable<Json>,"id"?: never,"loja_id"?: string | null,"mensagem"?: string,"mensalidade_id"?: string | null,"resolvido_em"?: string | null,"resolvido_por"?: string | null,"tipo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saas_alertas_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saas_alertas_mensalidade_id_fkey"
      columns: ["mensalidade_id"]
isOneToOne: false
      referencedRelation: "mensalidades"
      referencedColumns: ["id"]
    }
                  ]
                },"saas_config": {
                  Row: {
                    "antecedencia_dias": number,"aviso_dias": number,"carencia_dias": number,"id": boolean,"juros_mensal_percentual": number,"multa_percentual": number,"updated_at": string,"updated_by": string | null,"whatsapp_comercial": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "antecedencia_dias"?: number,"aviso_dias"?: number,"carencia_dias"?: number,"id"?: boolean,"juros_mensal_percentual"?: number,"multa_percentual"?: number,"updated_at"?: string,"updated_by"?: string | null,"whatsapp_comercial"?: string | null
                  }
                  Update: {
                    "antecedencia_dias"?: number,"aviso_dias"?: number,"carencia_dias"?: number,"id"?: boolean,"juros_mensal_percentual"?: number,"multa_percentual"?: number,"updated_at"?: string,"updated_by"?: string | null,"whatsapp_comercial"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"tanques": {
                  Row: {
                    "capacidade_litros": number,"created_at": string,"estoque_contado_em": string | null,"estoque_litros": number,"id": string,"loja_id": string,"nome": string,"produto_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacidade_litros": number,"created_at"?: string,"estoque_contado_em"?: string | null,"estoque_litros"?: number,"id"?: string,"loja_id": string,"nome": string,"produto_id": string
                  }
                  Update: {
                    "capacidade_litros"?: number,"created_at"?: string,"estoque_contado_em"?: string | null,"estoque_litros"?: number,"id"?: string,"loja_id"?: string,"nome"?: string,"produto_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tanques_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tanques_loja_id_produto_id_fkey"
      columns: ["loja_id","produto_id"]
isOneToOne: false
      referencedRelation: "produtos"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"venda_item_custos": {
                  Row: {
                    "custo_unitario_centavos": number,"item_id": string,"loja_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "custo_unitario_centavos": number,"item_id": string,"loja_id": string
                  }
                  Update: {
                    "custo_unitario_centavos"?: number,"item_id"?: string,"loja_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venda_item_custos_loja_id_item_id_fkey"
      columns: ["loja_id","item_id"]
isOneToOne: false
      referencedRelation: "venda_itens"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"venda_itens": {
                  Row: {
                    "bico_id": string | null,"combustivel": boolean,"id": string,"loja_id": string,"modo": string,"nome": string,"preco_unitario_centavos": number,"produto_id": string | null,"quantidade": number,"quantidade_base": number,"tanque_id": string | null,"total_centavos": number,"unidade": Database["public"]['Enums']["unidade"],"unidades_caixa": number | null,"venda_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bico_id"?: string | null,"combustivel"?: boolean,"id"?: string,"loja_id": string,"modo"?: string,"nome": string,"preco_unitario_centavos": number,"produto_id"?: string | null,"quantidade": number,"quantidade_base": number,"tanque_id"?: string | null,"total_centavos": number,"unidade": Database["public"]['Enums']["unidade"],"unidades_caixa"?: number | null,"venda_id": string
                  }
                  Update: {
                    "bico_id"?: string | null,"combustivel"?: boolean,"id"?: string,"loja_id"?: string,"modo"?: string,"nome"?: string,"preco_unitario_centavos"?: number,"produto_id"?: string | null,"quantidade"?: number,"quantidade_base"?: number,"tanque_id"?: string | null,"total_centavos"?: number,"unidade"?: Database["public"]['Enums']["unidade"],"unidades_caixa"?: number | null,"venda_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venda_itens_bico_id_fkey"
      columns: ["bico_id"]
isOneToOne: false
      referencedRelation: "bicos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venda_itens_loja_id_produto_id_fkey"
      columns: ["loja_id","produto_id"]
isOneToOne: false
      referencedRelation: "produtos"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "venda_itens_loja_id_tanque_id_fkey"
      columns: ["loja_id","tanque_id"]
isOneToOne: false
      referencedRelation: "tanques"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "venda_itens_loja_id_venda_id_fkey"
      columns: ["loja_id","venda_id"]
isOneToOne: false
      referencedRelation: "vendas"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"venda_pagamentos": {
                  Row: {
                    "forma": Database["public"]['Enums']["forma_pagamento"],"id": string,"loja_id": string,"recebido_centavos": number,"troco_centavos": number,"valor_centavos": number,"venda_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "forma": Database["public"]['Enums']["forma_pagamento"],"id"?: string,"loja_id": string,"recebido_centavos": number,"troco_centavos"?: number,"valor_centavos": number,"venda_id": string
                  }
                  Update: {
                    "forma"?: Database["public"]['Enums']["forma_pagamento"],"id"?: string,"loja_id"?: string,"recebido_centavos"?: number,"troco_centavos"?: number,"valor_centavos"?: number,"venda_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venda_pagamentos_loja_id_venda_id_fkey"
      columns: ["loja_id","venda_id"]
isOneToOne: false
      referencedRelation: "vendas"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                },"vendas": {
                  Row: {
                    "caixa_id": string,"cancelada_em": string | null,"cancelada_por": string | null,"chave_idempotencia": string,"cliente_id": string | null,"created_at": string,"desconto_centavos": number,"endereco_entrega": string | null,"entrega": boolean,"funcionario_id": string | null,"id": string,"loja_id": string,"motivo_cancelamento": string | null,"numero": number,"operador_id": string,"status": Database["public"]['Enums']["status_venda"],"subtotal_centavos": number,"taxa_entrega_centavos": number,"total_centavos": number
                  }
                  ComputedFields: never
                  Insert: {
                    "caixa_id": string,"cancelada_em"?: string | null,"cancelada_por"?: string | null,"chave_idempotencia": string,"cliente_id"?: string | null,"created_at"?: string,"desconto_centavos"?: number,"endereco_entrega"?: string | null,"entrega"?: boolean,"funcionario_id"?: string | null,"id"?: string,"loja_id": string,"motivo_cancelamento"?: string | null,"numero": number,"operador_id": string,"status"?: Database["public"]['Enums']["status_venda"],"subtotal_centavos": number,"taxa_entrega_centavos"?: number,"total_centavos": number
                  }
                  Update: {
                    "caixa_id"?: string,"cancelada_em"?: string | null,"cancelada_por"?: string | null,"chave_idempotencia"?: string,"cliente_id"?: string | null,"created_at"?: string,"desconto_centavos"?: number,"endereco_entrega"?: string | null,"entrega"?: boolean,"funcionario_id"?: string | null,"id"?: string,"loja_id"?: string,"motivo_cancelamento"?: string | null,"numero"?: number,"operador_id"?: string,"status"?: Database["public"]['Enums']["status_venda"],"subtotal_centavos"?: number,"taxa_entrega_centavos"?: number,"total_centavos"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendas_loja_id_caixa_id_fkey"
      columns: ["loja_id","caixa_id"]
isOneToOne: false
      referencedRelation: "caixas"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "vendas_loja_id_cliente_id_fkey"
      columns: ["loja_id","cliente_id"]
isOneToOne: false
      referencedRelation: "clientes"
      referencedColumns: ["loja_id","id"]
    },{
      foreignKeyName: "vendas_loja_id_fkey"
      columns: ["loja_id"]
isOneToOne: false
      referencedRelation: "lojas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendas_loja_id_funcionario_id_fkey"
      columns: ["loja_id","funcionario_id"]
isOneToOne: false
      referencedRelation: "funcionarios"
      referencedColumns: ["loja_id","id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_aceitar_convite":
{ Args: { "p_token": string,"p_user": string }; Returns: string
                           },
"_acrescentar_codigo":
{ Args: { "p_codigo": string,"p_produto": Omit<Database["public"]['Tables']["produtos"]['Row'], Database["public"]['Tables']["produtos"]['ComputedFields']> }; Returns: boolean
                           },
"_ajustar_exemplos":
{ Args: { "p_loja": string,"p_manter": boolean }; Returns: undefined
                           },
"_alerta":
{ Args: { "p_chave": string,"p_detalhes": Json,"p_loja": string,"p_mensagem": string,"p_mensalidade": string,"p_tipo": string }; Returns: undefined
                           },
"_asaas_aplicar":
{ Args: { "p": Json }; Returns: Json
                           },
"_asaas_cobrancas_para_apagar":
{ Args: { "p_loja": string }; Returns: {
              "asaas_id": string,"mensalidade_id": string
            }[]
                           },
"_asaas_concluir_evento":
{ Args: { "p_erro": string,"p_id": string,"p_resultado": string }; Returns: undefined
                           },
"_asaas_dados_cliente":
{ Args: { "p_loja": string }; Returns: Json
                           },
"_asaas_dados_cobranca":
{ Args: { "p_mensalidade": string }; Returns: Json
                           },
"_asaas_registrar_evento":
{ Args: { "p_evento": string,"p_id": string,"p_pagamento": string,"p_payload": Json }; Returns: boolean
                           },
"_asaas_salvar_cliente":
{ Args: { "p_cliente": string,"p_loja": string }; Returns: undefined
                           },
"_asaas_salvar_cobranca":
{ Args: { "p_asaas_id": string,"p_link": string,"p_mensalidade": string }; Returns: boolean
                           },
"_asaas_soltar_cobranca":
{ Args: { "p_asaas_id": string,"p_mensalidade": string }; Returns: undefined
                           },
"_brl":
{ Args: { "p": number }; Returns: string
                           },
"_caixa_autorizado":
{ Args: { "p_caixa": string }; Returns: {
              "aberto_em": string,
"contado_centavos": number | null,
"deixado_centavos": number | null,
"diferenca_centavos": number | null,
"esperado_centavos": number | null,
"fechado_em": string | null,
"fechado_por": string | null,
"fundo_centavos": number,
"id": string,
"loja_id": string,
"numero": number,
"observacao": string | null,
"operador_id": string,
"resumo": Json | null,
"status": Database["public"]['Enums']["status_caixa"]
            }
                          SetofOptions: {
        from: "*"
        to: "caixas"
        isOneToOne: true
        isSetofReturn: false
      } },
"_convite_dono":
{ Args: { "p_loja": string,"p_nome": string,"p_telefone": string }; Returns: Json
                           },
"_criar_loja":
{ Args: { "p_cnpj"?: string,"p_dono": string,"p_exemplos"?: boolean,"p_nome": string,"p_segmento": Database["public"]['Enums']["segmento"],"p_telefone"?: string }; Returns: string
                           },
"_dia_do_mes":
{ Args: { "p_data": string,"p_dia": number }; Returns: string
                           },
"_documento_valido":
{ Args: { "p": string }; Returns: boolean
                           },
"_exigir_gerente":
{ Args: { "p_loja": string,"p_msg": string }; Returns: undefined
                           },
"_exigir_loja_operante":
{ Args: { "p_loja": string }; Returns: {
              "balanca_digitos_codigo": number,
"balanca_digitos_valor": number,
"balanca_prefixo": string,
"balanca_tipo": string,
"chave_pix": string | null,
"cnpj": string | null,
"created_at": string,
"criada_por": string | null,
"demo": boolean,
"desconto_max_operador": number,
"id": string,
"nome": string,
"segmento": Database["public"]['Enums']["segmento"],
"telefone": string | null,
"updated_at": string,
"venda_sem_estoque": Database["public"]['Enums']["politica_estoque"]
            }
                          SetofOptions: {
        from: "*"
        to: "lojas"
        isOneToOne: true
        isSetofReturn: false
      } },
"_exigir_saas_admin":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_fiado_clientes":
{ Args: { "p_loja": string }; Returns: {
              "cliente_id": string,"desde": string,"dias": number,"saldo": number,"ultima_compra": string,"ultimo_pagamento": string
            }[]
                           },
"_gerar_mensalidades":
{ Args: { "p_loja"?: string }; Returns: number
                           },
"_hash_convite":
{ Args: { "p_token": string }; Returns: string
                           },
"_hoje_sp":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_ler_etiqueta":
{ Args: { "p_codigo": string,"p_loja": Omit<Database["public"]['Tables']["lojas"]['Row'], Database["public"]['Tables']["lojas"]['ComputedFields']> }; Returns: Record<string, unknown>
                           },
"_mensal_equivalente":
{ Args: { "a": Omit<Database["public"]['Tables']["assinaturas"]['Row'], Database["public"]['Tables']["assinaturas"]['ComputedFields']> }; Returns: number
                           },
"_msg_limite":
{ Args: { "p_qtd": number,"p_um": string,"p_varios": string }; Returns: string
                           },
"_observacao":
{ Args: { "p": string }; Returns: string
                           },
"_plano_da_loja":
{ Args: { "p_loja": string }; Returns: {
              "ativo": boolean,
"created_at": string,
"descricao": string | null,
"id": string,
"max_caixas": number | null,
"max_usuarios": number | null,
"nome": string,
"ordem": number,
"segmentos": (Database["public"]['Enums']["segmento"])[],
"updated_at": string,
"valor_anual_centavos": number | null,
"valor_mensal_centavos": number
            }
                          SetofOptions: {
        from: "*"
        to: "planos"
        isOneToOne: true
        isSetofReturn: false
      } },
"_plano_para":
{ Args: { "p_plano": string,"p_segmento": Database["public"]['Enums']["segmento"] }; Returns: {
              "ativo": boolean,
"created_at": string,
"descricao": string | null,
"id": string,
"max_caixas": number | null,
"max_usuarios": number | null,
"nome": string,
"ordem": number,
"segmentos": (Database["public"]['Enums']["segmento"])[],
"updated_at": string,
"valor_anual_centavos": number | null,
"valor_mensal_centavos": number
            }
                          SetofOptions: {
        from: "*"
        to: "planos"
        isOneToOne: true
        isSetofReturn: false
      } },
"_produto_estoque":
{ Args: { "p_produto": string }; Returns: {
              "ativo": boolean,
"categoria_id": string | null,
"codigo_balanca": string | null,
"combustivel": boolean,
"controla_estoque": boolean,
"created_at": string,
"estoque": number,
"estoque_contado_em": string | null,
"estoque_minimo": number,
"exemplo": boolean,
"id": string,
"loja_id": string,
"nome": string,
"preco_caixa_centavos": number | null,
"preco_centavos": number,
"unidade": Database["public"]['Enums']["unidade"],
"unidades_caixa": number | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "produtos"
        isOneToOne: true
        isSetofReturn: false
      } },
"_proxima_prevista":
{ Args: { "a": Omit<Database["public"]['Tables']["assinaturas"]['Row'], Database["public"]['Tables']["assinaturas"]['ComputedFields']> }; Returns: Json
                           },
"_proximo_vencimento":
{ Args: { "a": Omit<Database["public"]['Tables']["assinaturas"]['Row'], Database["public"]['Tables']["assinaturas"]['ComputedFields']> }; Returns: string
                           },
"_quantidade_valida":
{ Args: { "p_nome": string,"p_pode_zero"?: boolean,"p_qtd": number,"p_unidade": Database["public"]['Enums']["unidade"] }; Returns: number
                           },
"_resumo_caixa":
{ Args: { "p_caixa": string }; Returns: Json
                           },
"_saldo_cliente":
{ Args: { "p_cliente": string }; Returns: number
                           },
"_situacao_loja":
{ Args: { "p_loja": string }; Returns: Json
                           },
"_tanque_estoque":
{ Args: { "p_tanque": string }; Returns: {
              "capacidade_litros": number,
"created_at": string,
"estoque_contado_em": string | null,
"estoque_litros": number,
"id": string,
"loja_id": string,
"nome": string,
"produto_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "tanques"
        isOneToOne: true
        isSetofReturn: false
      } },
"_valor_do_plano":
{ Args: { "p": Omit<Database["public"]['Tables']["planos"]['Row'], Database["public"]['Tables']["planos"]['ComputedFields']>,"p_ciclo": Database["public"]['Enums']["ciclo_cobranca"] }; Returns: number
                           },
"abrir_caixa":
{ Args: { "p_fundo_centavos": number,"p_loja": string }; Returns: string
                           },
"aceitar_convite":
{ Args: { "p_token": string }; Returns: string
                           },
"admin_acao_loja":
{ Args: { "p": Json,"p_acao": string,"p_loja": string,"p_observacao": string }; Returns: Json
                           },
"admin_asaas":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_asaas_evento":
{ Args: { "p_id": string }; Returns: Json
                           },
"admin_cadastrar_loja":
{ Args: { "p": Json }; Returns: Json
                           },
"admin_link_dono":
{ Args: { "p_loja": string }; Returns: Json
                           },
"admin_loja":
{ Args: { "p_loja": string }; Returns: Json
                           },
"admin_painel":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_planos":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_resolver_alerta":
{ Args: { "p_id": number }; Returns: undefined
                           },
"admin_salvar_config":
{ Args: { "p": Json }; Returns: undefined
                           },
"admin_salvar_plano":
{ Args: { "p": Json }; Returns: string
                           },
"ajustar_estoque":
{ Args: { "p_motivo": string,"p_produto": string,"p_quantidade": number }; Returns: Json
                           },
"alterar_membro":
{ Args: { "p_ativo": boolean,"p_loja": string,"p_papel": Database["public"]['Enums']["papel"],"p_user": string }; Returns: undefined
                           },
"apagar_produtos_exemplo":
{ Args: { "p_loja": string }; Returns: Json
                           },
"cancelar_convite":
{ Args: { "p_convite": string }; Returns: undefined
                           },
"cancelar_venda":
{ Args: { "p_devolver_dinheiro"?: boolean,"p_motivo": string,"p_venda": string }; Returns: Json
                           },
"contar_estoque":
{ Args: { "p_motivo"?: string,"p_produto": string,"p_quantidade": number }; Returns: Json
                           },
"contato_comercial":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"credito_cliente":
{ Args: { "p_cliente": string }; Returns: Json
                           },
"criar_convite":
{ Args: { "p_loja": string,"p_nome"?: string,"p_papel": Database["public"]['Enums']["papel"],"p_telefone"?: string }; Returns: Json
                           },
"descarregar_tanque":
{ Args: { "p_custo_total_centavos"?: number,"p_documento"?: string,"p_fornecedor"?: string,"p_litros": number,"p_tanque": string }; Returns: Json
                           },
"eh_saas_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"entrada_estoque":
{ Args: { "p_custo_total_centavos"?: number,"p_documento"?: string,"p_fornecedor"?: string,"p_produto": string,"p_quantidade": number }; Returns: Json
                           },
"estornar_recebimento":
{ Args: { "p_motivo": string,"p_recebimento": string }; Returns: Json
                           },
"extrato_cliente":
{ Args: { "p_cliente": string,"p_limite"?: number }; Returns: Json
                           },
"fechar_caixa":
{ Args: { "p_caixa": string,"p_contado_centavos": number,"p_deixado_centavos"?: number,"p_observacao"?: string }; Returns: Json
                           },
"fiado_atrasado":
{ Args: { "p_loja": string }; Returns: Json
                           },
"fiado_cliente":
{ Args: { "p_cliente": string }; Returns: Json
                           },
"finalizar_venda":
{ Args: { "p_venda": Json }; Returns: Json
                           },
"historico_estoque":
{ Args: { "p_limite"?: number,"p_produto": string }; Returns: Json
                           },
"importar_produtos":
{ Args: { "p_linhas": Json,"p_loja": string }; Returns: Json
                           },
"listar_clientes":
{ Args: { "p_busca"?: string,"p_limite"?: number,"p_loja": string,"p_pagina"?: number,"p_situacao"?: string }; Returns: Json
                           },
"listar_equipe":
{ Args: { "p_loja": string }; Returns: Json
                           },
"listar_vendas":
{ Args: { "p_ate": string,"p_cliente"?: string,"p_de": string,"p_forma"?: Database["public"]['Enums']["forma_pagamento"],"p_limite"?: number,"p_loja": string,"p_operador"?: string,"p_pagina"?: number,"p_status"?: Database["public"]['Enums']["status_venda"] }; Returns: Json
                           },
"medir_tanque":
{ Args: { "p_litros": number,"p_motivo"?: string,"p_tanque": string }; Returns: Json
                           },
"mensalidade_para_pagar":
{ Args: { "p_mensalidade": string }; Returns: Json
                           },
"meu_papel":
{ Args: { "p_loja": string }; Returns: Database["public"]['Enums']["papel"]
                           },
"meus_acessos_desativados":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"minha_assinatura":
{ Args: { "p_loja": string }; Returns: Json
                           },
"minhas_lojas":
{ Args: { "p_minimo"?: Database["public"]['Enums']["papel"] }; Returns: string[]
                           },
"movimentar_caixa":
{ Args: { "p_caixa": string,"p_motivo"?: string,"p_tipo": Database["public"]['Enums']["tipo_movimento"],"p_valor_centavos": number }; Returns: string
                           },
"painel_hoje":
{ Args: { "p_loja": string }; Returns: Json
                           },
"proximo_numero":
{ Args: { "p_chave": string,"p_loja": string }; Returns: number
                           },
"receber_cliente":
{ Args: { "p_recebimento": Json }; Returns: Json
                           },
"relatorio_mes":
{ Args: { "p_loja": string,"p_mes": string }; Returns: Json
                           },
"remover_codigo":
{ Args: { "p_codigo": string }; Returns: undefined
                           },
"resumo_caixa":
{ Args: { "p_caixa": string }; Returns: Json
                           },
"salvar_cliente":
{ Args: { "p_cliente": Json }; Returns: string
                           },
"salvar_produto":
{ Args: { "p": Json }; Returns: string
                           },
"semear_catalogo":
{ Args: { "p_loja": string,"p_segmento": Database["public"]['Enums']["segmento"] }; Returns: undefined
                           },
"situacao_loja":
{ Args: { "p_loja": string }; Returns: Json
                           },
"sugestao_fundo":
{ Args: { "p_loja": string }; Returns: number
                           },
"vendas_do_mes":
{ Args: { "p_loja": string,"p_mes": string }; Returns: Json
                           },
"ver_convite":
{ Args: { "p_token": string }; Returns: Json
                           },
"vincular_codigo":
{ Args: { "p_codigo": string,"p_produto": string }; Returns: boolean
                           }
          }
          Enums: {
            "ciclo_cobranca": "mensal"|"anual","forma_pagamento": "pix"|"dinheiro"|"debito"|"credito"|"prazo","funcao_funcionario": "operador"|"frentista"|"vendedor"|"entregador","papel": "operador"|"gerente"|"dono","politica_estoque": "avisar"|"bloquear","segmento": "comercio"|"posto"|"distribuidora","status_caixa": "aberto"|"fechado","status_mensalidade": "aberta"|"paga"|"cancelada","status_venda": "concluida"|"cancelada","tipo_mov_estoque": "entrada"|"contagem"|"ajuste"|"descarga"|"medicao","tipo_movimento": "sangria"|"suprimento"|"devolucao","unidade": "UN"|"KG"|"L"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "ciclo_cobranca": ["mensal", "anual"],"forma_pagamento": ["pix", "dinheiro", "debito", "credito", "prazo"],"funcao_funcionario": ["operador", "frentista", "vendedor", "entregador"],"papel": ["operador", "gerente", "dono"],"politica_estoque": ["avisar", "bloquear"],"segmento": ["comercio", "posto", "distribuidora"],"status_caixa": ["aberto", "fechado"],"status_mensalidade": ["aberta", "paga", "cancelada"],"status_venda": ["concluida", "cancelada"],"tipo_mov_estoque": ["entrada", "contagem", "ajuste", "descarga", "medicao"],"tipo_movimento": ["sangria", "suprimento", "devolucao"],"unidade": ["UN", "KG", "L"]
          }
        }
} as const
