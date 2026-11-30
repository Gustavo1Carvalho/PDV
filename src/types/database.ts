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
            "bicos": {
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
                },"categorias": {
                  Row: {
                    "created_at": string,"id": string,"loja_id": string,"nome": string,"ordem": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"loja_id": string,"nome": string,"ordem"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"loja_id"?: string,"nome"?: string,"ordem"?: number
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
                },"convites": {
                  Row: {
                    "aceito_em": string | null,"created_at": string,"criado_por": string | null,"email": string,"expira_em": string,"id": string,"loja_id": string,"papel": Database["public"]['Enums']["papel"]
                  }
                  ComputedFields: never
                  Insert: {
                    "aceito_em"?: string | null,"created_at"?: string,"criado_por"?: string | null,"email": string,"expira_em"?: string,"id"?: string,"loja_id": string,"papel"?: Database["public"]['Enums']["papel"]
                  }
                  Update: {
                    "aceito_em"?: string | null,"created_at"?: string,"criado_por"?: string | null,"email"?: string,"expira_em"?: string,"id"?: string,"loja_id"?: string,"papel"?: Database["public"]['Enums']["papel"]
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
                    "cnpj": string | null,"created_at": string,"criada_por": string | null,"id": string,"nome": string,"segmento": Database["public"]['Enums']["segmento"],"status": Database["public"]['Enums']["status_assinatura"],"telefone": string | null,"teste_ate": string,"updated_at": string,"venda_sem_estoque": Database["public"]['Enums']["politica_estoque"]
                  }
                  ComputedFields: never
                  Insert: {
                    "cnpj"?: string | null,"created_at"?: string,"criada_por"?: string | null,"id"?: string,"nome": string,"segmento": Database["public"]['Enums']["segmento"],"status"?: Database["public"]['Enums']["status_assinatura"],"telefone"?: string | null,"teste_ate"?: string,"updated_at"?: string,"venda_sem_estoque"?: Database["public"]['Enums']["politica_estoque"]
                  }
                  Update: {
                    "cnpj"?: string | null,"created_at"?: string,"criada_por"?: string | null,"id"?: string,"nome"?: string,"segmento"?: Database["public"]['Enums']["segmento"],"status"?: Database["public"]['Enums']["status_assinatura"],"telefone"?: string | null,"teste_ate"?: string,"updated_at"?: string,"venda_sem_estoque"?: Database["public"]['Enums']["politica_estoque"]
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
                    "ativo": boolean,"categoria_id": string | null,"codigo_barras": string | null,"combustivel": boolean,"controla_estoque": boolean,"created_at": string,"estoque": number,"estoque_minimo": number,"id": string,"loja_id": string,"nome": string,"preco_caixa_centavos": number | null,"preco_centavos": number,"unidade": Database["public"]['Enums']["unidade"],"unidades_caixa": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ativo"?: boolean,"categoria_id"?: string | null,"codigo_barras"?: string | null,"combustivel"?: boolean,"controla_estoque"?: boolean,"created_at"?: string,"estoque"?: number,"estoque_minimo"?: number,"id"?: string,"loja_id": string,"nome": string,"preco_caixa_centavos"?: number | null,"preco_centavos": number,"unidade"?: Database["public"]['Enums']["unidade"],"unidades_caixa"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "ativo"?: boolean,"categoria_id"?: string | null,"codigo_barras"?: string | null,"combustivel"?: boolean,"controla_estoque"?: boolean,"created_at"?: string,"estoque"?: number,"estoque_minimo"?: number,"id"?: string,"loja_id"?: string,"nome"?: string,"preco_caixa_centavos"?: number | null,"preco_centavos"?: number,"unidade"?: Database["public"]['Enums']["unidade"],"unidades_caixa"?: number | null,"updated_at"?: string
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
                },"tanques": {
                  Row: {
                    "capacidade_litros": number,"created_at": string,"estoque_litros": number,"id": string,"loja_id": string,"nome": string,"produto_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacidade_litros": number,"created_at"?: string,"estoque_litros"?: number,"id"?: string,"loja_id": string,"nome": string,"produto_id": string
                  }
                  Update: {
                    "capacidade_litros"?: number,"created_at"?: string,"estoque_litros"?: number,"id"?: string,"loja_id"?: string,"nome"?: string,"produto_id"?: string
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
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "criar_loja":
{ Args: { "p_cnpj"?: string,"p_nome": string,"p_segmento": Database["public"]['Enums']["segmento"],"p_telefone"?: string }; Returns: string
                           },
"eh_saas_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"meu_papel":
{ Args: { "p_loja": string }; Returns: Database["public"]['Enums']["papel"]
                           },
"minhas_lojas":
{ Args: { "p_minimo"?: Database["public"]['Enums']["papel"] }; Returns: string[]
                           },
"semear_catalogo":
{ Args: { "p_loja": string,"p_segmento": Database["public"]['Enums']["segmento"] }; Returns: undefined
                           }
          }
          Enums: {
            "funcao_funcionario": "operador"|"frentista"|"vendedor"|"entregador","papel": "operador"|"gerente"|"dono","politica_estoque": "avisar"|"bloquear","segmento": "comercio"|"posto"|"distribuidora","status_assinatura": "teste"|"ativa"|"atrasada"|"bloqueada"|"cancelada","unidade": "UN"|"KG"|"L"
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
            "funcao_funcionario": ["operador", "frentista", "vendedor", "entregador"],"papel": ["operador", "gerente", "dono"],"politica_estoque": ["avisar", "bloquear"],"segmento": ["comercio", "posto", "distribuidora"],"status_assinatura": ["teste", "ativa", "atrasada", "bloqueada", "cancelada"],"unidade": ["UN", "KG", "L"]
          }
        }
} as const
