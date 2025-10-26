import { useRef, useState } from "react";
import { motion } from "motion/react";
import { CircleAvatar } from "./circle-avatar";
import { Popover } from "./popover";
import defaultAvatar from "@/assets/images/png/default_avatar.png";
import SearchIcon from "@/assets/images/svg/search.svg";
import { useAuthStore } from "@/store/auth";
import { ProfileMenu } from "./profile-menu";
import { Interaction } from "../interaction";
import { FullLogo } from "./full-logo";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { useNavigate } from "react-router-dom";

import { useClaimStore } from "@/store/useClaimStore";

import { LinearLoader } from "@/features/chat/components/loaders";

// Animation variants
const headerVariants = {
  hidden: { y: -100, opacity: 0 },
  visible: {
    y: 0,
    opacity: 1,
    transition: {
      type: "spring",
      damping: 20,
      stiffness: 300,
      when: "beforeChildren",
      staggerChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { y: -20, opacity: 0 },
  visible: { y: 0, opacity: 1 },
};

export const DashboardHeader = () => {
   const isClaimLoading = useClaimStore((state) => state.isClaimLoading);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { user } = useAuthStore();
   const navigate = useNavigate();

  const { logOut } = useAuth();

  return (
    <>
     
    </>
  );
};
