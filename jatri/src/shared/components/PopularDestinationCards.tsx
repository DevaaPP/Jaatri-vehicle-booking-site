"use client";

import Image from "next/image";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { LocalizedText } from "@/context/LanguageContext";
import { POPULAR_DESTINATIONS, destinationPhoto, popularDestinationHref } from "@/lib/popularDestinations";
import styles from "./popular-destinations.module.css";

export default function PopularDestinationCards({ explore = false }: { explore?: boolean }) {
  return (
    <div className={`${styles.grid} ${explore ? styles.exploreGrid : ""}`}>
      {POPULAR_DESTINATIONS.map((destination) => (
        <Link key={destination.id} href={popularDestinationHref(destination)} className={styles.card}>
          <div className={styles.image}>
            <Image
              src={destinationPhoto(destination)}
              alt=""
              fill
              sizes={explore ? "(max-width: 767px) 45vw, (max-width: 1330px) 23vw, 285px" : "(max-width: 515px) 45vw, 245px"}
            />
          </div>
          <div className={styles.label}>
            <div className={styles.name}>
              <MapPin size={14} aria-hidden="true" />
              <strong><LocalizedText id={`exploreDestinations.${destination.id}`} fallback={destination.name} /></strong>
            </div>
            <p className={styles.description}><LocalizedText id={`exploreDestinations.${destination.id}Detail`} fallback={destination.detail} /></p>
          </div>
        </Link>
      ))}
    </div>
  );
}
