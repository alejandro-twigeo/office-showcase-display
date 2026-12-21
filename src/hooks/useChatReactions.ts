import { useEffect, useId, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { REACTION_EMOJIS } from "@/hooks/useKudosReactions";

interface Reaction {
  id: string;
  message_id: string;
  emoji: string;
  player_name: string;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  names: string[];
  mine: boolean;
}

// The reactions table isn't in the generated types yet
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (supabase as any).from("chat_reactions");

/**
 * Emoji reactions on chat messages, live (supabase/migrations/20261221100000_chat_reactions.sql).
 * `toggle` adds your reaction, or takes it back if you already gave that one.
 */
export function useChatReactions(me: string | null) {
  const queryClient = useQueryClient();
  const channelName = `chat-reactions-${useId()}`;

  const { data: reactions = [] } = useQuery<Reaction[]>({
    queryKey: ["chat-reactions"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await table()
        .select("id, message_id, emoji, player_name")
        .order("created_at", { ascending: true })
        .limit(3000);
      if (error) return []; // before the database step has run
      return (data ?? []) as Reaction[];
    },
  });

  useEffect(() => {
    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_reactions" }, () => {
        queryClient.invalidateQueries({ queryKey: ["chat-reactions"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [channelName, queryClient]);

  const isMe = (n: string) => !!me && n.trim().toLowerCase() === me.trim().toLowerCase();

  /** For one message: each emoji used, how many, who, and whether you did */
  const forMessage = useMemo(() => {
    const map = new Map<string, ReactionSummary[]>();
    for (const r of reactions) {
      const list = map.get(r.message_id) ?? [];
      let item = list.find((x) => x.emoji === r.emoji);
      if (!item) {
        item = { emoji: r.emoji, count: 0, names: [], mine: false };
        list.push(item);
      }
      item.count++;
      item.names.push(r.player_name);
      if (isMe(r.player_name)) item.mine = true;
      map.set(r.message_id, list);
    }
    const rank = (e: string) => {
      const i = REACTION_EMOJIS.indexOf(e as never);
      return i === -1 ? REACTION_EMOJIS.length : i;
    };
    for (const list of map.values()) list.sort((a, b) => rank(a.emoji) - rank(b.emoji));
    return (id: string) => map.get(id) ?? [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reactions, me]);

  const toggle = useMutation({
    mutationFn: async ({ messageId, emoji }: { messageId: string; emoji: string }) => {
      if (!me) throw new Error("not logged in");
      const mine = reactions.find((r) => r.message_id === messageId && r.emoji === emoji && isMe(r.player_name));
      const { error } = mine
        ? await table().delete().eq("id", mine.id)
        : await table().insert({ message_id: messageId, emoji, player_name: me });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["chat-reactions"] }),
  });

  return { forMessage, toggle };
}
