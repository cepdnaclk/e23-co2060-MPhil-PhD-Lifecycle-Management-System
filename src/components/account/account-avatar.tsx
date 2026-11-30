import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { accountInitials } from "@/lib/account/model";

export function AccountAvatar({
  name, url, className, large = false,
}: {
  name: string;
  url?: string | null;
  className?: string;
  large?: boolean;
}) {
  return (
    <Avatar className={className} aria-hidden="true">
      {url && <AvatarImage src={large ? `${url}&size=384` : url} alt="" />}
      <AvatarFallback>{accountInitials(name)}</AvatarFallback>
    </Avatar>
  );
}
