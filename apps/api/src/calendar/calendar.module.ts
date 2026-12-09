import { Module } from "@nestjs/common";
import { CalendarController } from "#src/calendar/calendar.controller.ts";

/** Calendar feature module: meetups and RSVPs. */
@Module({ controllers: [CalendarController] })
export class CalendarModule {}
