import { OperatorController } from "./operator.controller";
import express from "express"

const router =express.Router();



router.get('/',OperatorController.getAllOperators); 

export const OperatorRoutes =router;

