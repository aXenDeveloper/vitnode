import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@vitnode/core/components/ui/button";

const API = "/api/local-payments/purchases";

interface Item {
  attempts: string[];
  item: string;
  paid: boolean;
  title: string;
}

export const Route = createFileRoute("/_main/shop")({ component: Shop });

const statusOf = ({ attempts, paid }: Item) => {
  if (paid) return "Paid";
  if (attempts[0] === "pending") return "Waiting for payment";

  return attempts[0] === "expired" ? "Checkout closed" : "Not bought";
};

function Shop() {
  const { data = [] } = useQuery({
    queryFn: async () => {
      const response = await fetch(API);
      if (!response.ok) throw new Error("The shop did not answer.");

      return (await response.json()) as Item[];
    },
    queryKey: ["shop"],
    // The page says what the server knows, which a webhook can change.
    refetchInterval: 2000,
  });
  const buy = useMutation({
    mutationFn: async (item: string) => {
      const response = await fetch(`${API}/checkout`, {
        body: JSON.stringify({ item }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      if (!response.ok) throw new Error("The checkout did not start.");
      const { redirectUrl } = (await response.json()) as {
        redirectUrl: string;
      };
      location.assign(redirectUrl);
    },
  });

  return (
    <main className="container mx-auto p-4">
      <h1>Shop</h1>
      <ul>
        {data.map(item => (
          <li key={item.item}>
            {item.title}: {statusOf(item)}{" "}
            {item.paid ? null : (
              <Button
                onClick={() => {
                  buy.mutate(item.item);
                }}
              >
                Buy {item.title}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
